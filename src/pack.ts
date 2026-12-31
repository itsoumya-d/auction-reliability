import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface CountryRule {
  id: string;
  what: string;
  values: Record<string, number | boolean | string>;
  source_url: string;
  checked_on: string;
}

export interface CountryPack {
  country: string;
  name: string;
  checked_on: string;
  rules: CountryRule[];
}

export interface RuntimeSettings {
  country: string;
  timeZone: string;
}

export interface WatchLatestEntry {
  country: string;
  url: string;
  hash: string;
  last_changed_on: string;
  last_checked_on: string;
}

export interface WatchLatest {
  updated_on: string | null;
  sources: Record<string, WatchLatestEntry>;
}

export interface PackFreshness {
  country: string;
  timeZone: string;
  rules_checked_on: string;
  latest_source_change: string | null;
  stale: boolean;
  warning: string | null;
}

export class UnsupportedCountryError extends Error {}

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, "..");
const PACKS_DIR = path.join(REPO_ROOT, "packs");
const DEFAULT_WATCH_LATEST = path.join(REPO_ROOT, "watch", "latest.json");

/** Reads country and time zone from runtime settings (defaults: nl and system time zone). */
export function getRuntimeSettings(env: NodeJS.ProcessEnv = process.env): RuntimeSettings {
  const country = (env.COUNTRY || "nl").trim().toLowerCase();
  const timeZone = (env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC").trim();
  return { country, timeZone };
}

/** Lists sorted country codes that have a rules.json pack on disk. */
export function listSupportedCountries(): string[] {
  if (!fs.existsSync(PACKS_DIR)) return [];
  return fs
    .readdirSync(PACKS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(PACKS_DIR, entry.name, "rules.json")))
    .map((entry) => entry.name)
    .sort();
}

/** Loads and validates a country rule pack; never silently guesses unknown codes. */
export function loadCountryPack(country = "nl"): CountryPack {
  const code = country.trim().toLowerCase();
  const supported = listSupportedCountries();
  if (!code || !/^[a-z]{2}$/.test(code) || !supported.includes(code)) {
    throw new UnsupportedCountryError(
      `Unsupported country '${country}'. Supported countries: ${supported.join(", ") || "none"}`
    );
  }
  const filePath = path.join(PACKS_DIR, code, "rules.json");
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw) as CountryPack;
}

/** Checks watch/latest.json for the active country and warns if rules lag a newer source change. */
export function checkPackFreshness(
  country?: string,
  opts?: { watchLatestPath?: string; env?: NodeJS.ProcessEnv; warn?: (msg: string) => void }
): PackFreshness {
  const settings = getRuntimeSettings(opts?.env);
  const code = (country ?? settings.country).trim().toLowerCase();
  const pack = loadCountryPack(code);
  const latestPath = opts?.watchLatestPath ?? DEFAULT_WATCH_LATEST;
  let latestSourceChange: string | null = null;
  if (fs.existsSync(latestPath)) {
    const latest = JSON.parse(fs.readFileSync(latestPath, "utf8")) as WatchLatest;
    for (const entry of Object.values(latest.sources ?? {})) {
      if ((entry.country ?? "").toLowerCase() !== code) continue;
      if (entry.last_changed_on && (!latestSourceChange || entry.last_changed_on > latestSourceChange)) {
        latestSourceChange = entry.last_changed_on;
      }
    }
  }
  const stale = Boolean(latestSourceChange && latestSourceChange > pack.checked_on);
  const warning = stale
    ? `Country pack '${code}' (checked_on ${pack.checked_on}, tz ${settings.timeZone}) is older than source change on ${latestSourceChange}.`
    : null;
  if (warning && opts?.warn) {
    opts.warn(warning);
  }
  return {
    country: code,
    timeZone: settings.timeZone,
    rules_checked_on: pack.checked_on,
    latest_source_change: latestSourceChange,
    stale,
    warning,
  };
}

/** Looks up numeric/boolean rule values across a pack by rule id prefix or field name. */
export function readRuleValue<T extends number | boolean>(pack: CountryPack, key: string, fallback: T): T {
  for (const rule of pack.rules) {
    if (key in rule.values) {
      return rule.values[key] as T;
    }
  }
  return fallback;
}
