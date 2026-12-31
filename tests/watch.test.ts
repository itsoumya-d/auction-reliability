import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkPackFreshness, getRuntimeSettings } from "../src/pack.js";

const WATCH_SCRIPT = path.resolve("scripts/watch.py");

function makeTmpEnv(htmlContent: string) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ar-watch-"));
  const fixtureDir = path.join(root, "fixtures");
  const watchDir = path.join(root, "watch");
  const lockPath = path.join(root, "sources.lock.json");
  const summaryPath = path.join(root, "summary.txt");
  fs.mkdirSync(fixtureDir, { recursive: true });
  fs.writeFileSync(
    lockPath,
    JSON.stringify({
      checked_on: "2026-12-20",
      sources: [
        {
          country: "de",
          id: "de_bgb_355_withdrawal_period",
          title: "BGB § 355",
          source_url: "https://www.gesetze-im-internet.de/bgb/__355.html",
          checked_on: "2026-12-11",
        },
      ],
    }),
    "utf8"
  );
  fs.writeFileSync(path.join(fixtureDir, "de_bgb_355_withdrawal_period.html"), htmlContent, "utf8");
  return { root, fixtureDir, watchDir, lockPath, summaryPath };
}

function runWatch(env: ReturnType<typeof makeTmpEnv>, today: string) {
  const out = execFileSync(
    "python3",
    [
      WATCH_SCRIPT,
      "--lock-file",
      env.lockPath,
      "--watch-dir",
      env.watchDir,
      "--fixture-dir",
      env.fixtureDir,
      "--today",
      today,
      "--summary-file",
      env.summaryPath,
    ],
    { encoding: "utf8" }
  );
  return JSON.parse(out.trim()) as { checked: number; changed: Array<{ file: string }>; errors: Array<{ error: string }> };
}

describe("Daily official-source watch", () => {
  it("WATCH_UNCHANGED_WRITES_NOTHING: unchanged fixture writes zero dated files and exits 0", () => {
    const env = makeTmpEnv("<html><body><p>Die Widerrufsfrist betraegt 14 Tage.</p></body></html>");
    try {
      runWatch(env, "2026-12-30"); // baseline snapshot
      const report = runWatch(env, "2026-12-31");
      expect(report.checked).toBe(1);
      expect(report.changed).toHaveLength(0);
      expect(report.errors).toHaveLength(0);
      expect(fs.existsSync(path.join(env.watchDir, "de"))).toBe(false);
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it("WATCH_ONE_LINE_CHANGE_WRITES_ONE_FILE: one-line change writes exactly one dated diff file and updates latest.json", () => {
    const env = makeTmpEnv("<html><body><p>Die Widerrufsfrist betraegt 14 Tage.</p></body></html>");
    try {
      runWatch(env, "2026-12-30");
      fs.writeFileSync(
        path.join(env.fixtureDir, "de_bgb_355_withdrawal_period.html"),
        "<html><body><p>Die Widerrufsfrist betraegt 15 Tage.</p></body></html>",
        "utf8"
      );
      const report = runWatch(env, "2026-12-31");
      expect(report.changed).toHaveLength(1);
      const deDir = path.join(env.watchDir, "de");
      const files = fs.readdirSync(deDir);
      expect(files).toEqual(["2026-12-31.json"]);
      const diffDoc = JSON.parse(fs.readFileSync(path.join(deDir, "2026-12-31.json"), "utf8"));
      expect(diffDoc.old_hash).not.toBe(diffDoc.new_hash);
      expect(diffDoc.changed_lines.some((l: string) => l.includes("15 Tage"))).toBe(true);
      const latest = JSON.parse(fs.readFileSync(path.join(env.watchDir, "latest.json"), "utf8"));
      expect(latest.sources.de_bgb_355_withdrawal_period.last_changed_on).toBe("2026-12-31");
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it("WATCH_UNREACHABLE_EXITS_ZERO: missing fixture or unreachable source is logged and exits 0", () => {
    const env = makeTmpEnv("<html><body>unused</body></html>");
    try {
      fs.unlinkSync(path.join(env.fixtureDir, "de_bgb_355_withdrawal_period.html"));
      const report = runWatch(env, "2026-12-31");
      expect(report.changed).toHaveLength(0);
      expect(report.errors).toHaveLength(1);
      expect(fs.readFileSync(env.summaryPath, "utf8")).toMatch(/UNREACHABLE/);
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it("RUNTIME_STALE_PACK_WARNS: warns when watch/latest.json change is newer than pack checked_on", () => {
    const env = makeTmpEnv("<html><body>ok</body></html>");
    try {
      fs.mkdirSync(env.watchDir, { recursive: true });
      const latestPath = path.join(env.watchDir, "latest.json");
      fs.writeFileSync(
        latestPath,
        JSON.stringify({
          updated_on: "2027-01-10",
          sources: {
            de_bgb_355_withdrawal_period: {
              country: "de",
              url: "https://www.gesetze-im-internet.de/bgb/__355.html",
              hash: "abc",
              last_changed_on: "2027-01-10",
              last_checked_on: "2027-01-10",
            },
          },
        }),
        "utf8"
      );
      const warnings: string[] = [];
      const res = checkPackFreshness("de", {
        watchLatestPath: latestPath,
        env: { COUNTRY: "de", TZ: "Europe/Berlin" },
        warn: (m) => warnings.push(m),
      });
      expect(res.stale).toBe(true);
      expect(res.timeZone).toBe("Europe/Berlin");
      expect(warnings).toHaveLength(1);
      expect(warnings[0]).toMatch(/2027-01-10/);
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it("RUNTIME_CURRENT_PACK_NO_WARNING: does not warn when pack checked_on matches or exceeds latest source change", () => {
    const env = makeTmpEnv("<html><body>ok</body></html>");
    try {
      fs.mkdirSync(env.watchDir, { recursive: true });
      const latestPath = path.join(env.watchDir, "latest.json");
      fs.writeFileSync(
        latestPath,
        JSON.stringify({
          updated_on: "2026-12-01",
          sources: {
            de_bgb_355_withdrawal_period: {
              country: "de",
              url: "https://www.gesetze-im-internet.de/bgb/__355.html",
              hash: "abc",
              last_changed_on: "2026-12-01",
              last_checked_on: "2026-12-01",
            },
          },
        }),
        "utf8"
      );
      const warnings: string[] = [];
      const res = checkPackFreshness("de", { watchLatestPath: latestPath, warn: (m) => warnings.push(m) });
      expect(res.stale).toBe(false);
      expect(res.warning).toBeNull();
      expect(warnings).toHaveLength(0);
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });

  it("RUNTIME_DEFAULTS_TIMEZONE_AND_NEVER_MUTATES_RULES: defaults to system timezone and leaves packs/de/rules.json untouched", () => {
    const rulesPath = path.resolve("packs/de/rules.json");
    const beforeHash = crypto.createHash("sha256").update(fs.readFileSync(rulesPath)).digest("hex");
    const env = makeTmpEnv("<html><body><p>14 Tage</p></body></html>");
    try {
      runWatch(env, "2026-12-30");
      fs.writeFileSync(path.join(env.fixtureDir, "de_bgb_355_withdrawal_period.html"), "<html><body><p>21 Tage</p></body></html>", "utf8");
      runWatch(env, "2026-12-31");
      const afterHash = crypto.createHash("sha256").update(fs.readFileSync(rulesPath)).digest("hex");
      expect(afterHash).toBe(beforeHash);
      const settings = getRuntimeSettings({});
      expect(settings.country).toBe("nl");
      expect(settings.timeZone.length).toBeGreaterThan(0);
    } finally {
      fs.rmSync(env.root, { recursive: true, force: true });
    }
  });
});
