#!/usr/bin/env python3
"""Daily official-source watcher for auction-reliability country packs.

Checks every non-internal source_url in sources.lock.json, strips HTML markup,
hashes normalized text, and writes watch/<country>/<YYYY-MM-DD>.json plus
watch/latest.json ONLY when a source hash changes. Unreachable pages are
recorded in the run summary and never make the script exit non-zero.
"""
from __future__ import annotations

import argparse
import datetime as dt
import difflib
import hashlib
import json
import os
import re
import sys
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from typing import Any


class _TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self._skip = False
        self._parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() in {"script", "style", "noscript"}:
            self._skip = True

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() in {"script", "style", "noscript"}:
            self._skip = False

    def handle_data(self, data: str) -> None:
        if not self._skip:
            self._parts.append(data)

    def text(self) -> str:
        joined = "\n".join(self._parts)
        lines = [re.sub(r"\s+", " ", line).strip() for line in joined.splitlines()]
        return "\n".join(line for line in lines if line)


def strip_html(raw: str) -> str:
    parser = _TextExtractor()
    parser.feed(raw)
    return parser.text()


def hash_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def diff_lines(old_text: str, new_text: str) -> list[str]:
    diff = list(
        difflib.unified_diff(
            old_text.splitlines(),
            new_text.splitlines(),
            fromfile="previous",
            tofile="current",
            lineterm="",
            n=0,
        )
    )
    return [line for line in diff if line.startswith(("+", "-")) and not line.startswith(("+++", "---"))]


def _read_source(entry: dict[str, Any], fixture_dir: Path | None, timeout: float) -> str:
    sid = entry["id"]
    url = entry["source_url"]
    if fixture_dir is not None:
        for name in (f"{sid}.html", f"{sid}.txt"):
            candidate = fixture_dir / name
            if candidate.exists():
                return candidate.read_text(encoding="utf-8")
        raise FileNotFoundError(f"fixture missing for {sid}")
    req = urllib.request.Request(url, headers={"User-Agent": "auction-reliability-source-watch/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
    return raw.decode("utf-8", errors="replace")


def _load_json(path: Path, default: dict[str, Any]) -> dict[str, Any]:
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def _write_summary(summary_path: Path | None, report: dict[str, Any]) -> None:
    lines = [
        f"Source watch ({report['date']}): checked={report['checked']} changed={len(report['changed'])} errors={len(report['errors'])}"
    ]
    for item in report["changed"]:
        lines.append(f"- CHANGED {item['country']}/{item['source_id']}: {item['file']}")
    for err in report["errors"]:
        lines.append(f"- UNREACHABLE {err['country']}/{err['source_id']} ({err['url']}): {err['error']}")
    text = "\n".join(lines) + "\n"
    if summary_path is not None:
        summary_path.parent.mkdir(parents=True, exist_ok=True)
        with summary_path.open("a", encoding="utf-8") as fh:
            fh.write(text)
    env_summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if env_summary:
        with open(env_summary, "a", encoding="utf-8") as fh:
            fh.write(text)


def run_watch(
    lock_path: Path,
    watch_dir: Path,
    fixture_dir: Path | None = None,
    today: str | None = None,
    timeout: float = 15.0,
    summary_path: Path | None = None,
) -> dict[str, Any]:
    date_str = today or dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d")
    if not lock_path.exists():
        lock_path.write_text(json.dumps({"checked_on": date_str, "sources": []}, indent=2) + "\n", encoding="utf-8")
    lock = _load_json(lock_path, {"sources": []})
    latest_path = watch_dir / "latest.json"
    snapshots_dir = watch_dir / "snapshots"
    latest = _load_json(latest_path, {"updated_on": None, "sources": {}})
    latest_sources: dict[str, Any] = latest.setdefault("sources", {})

    checked = 0
    changed: list[dict[str, Any]] = []
    errors: list[dict[str, Any]] = []
    latest_dirty = False

    for entry in lock.get("sources", []):
        url = str(entry.get("source_url", ""))
        if not url or url.startswith("internal:"):
            continue
        checked += 1
        sid = str(entry["id"])
        country = str(entry.get("country", "unknown")).lower()
        try:
            raw = _read_source(entry, fixture_dir, timeout)
            normalized = strip_html(raw)
            new_hash = hash_text(normalized)
        except Exception as exc:
            errors.append({"country": country, "source_id": sid, "url": url, "error": str(exc)[:200]})
            continue

        prev = latest_sources.get(sid)
        snap_path = snapshots_dir / f"{sid}.txt"
        old_text = snap_path.read_text(encoding="utf-8") if snap_path.exists() else ""

        if prev is None:
            latest_sources[sid] = {
                "country": country,
                "url": url,
                "hash": new_hash,
                "last_changed_on": date_str,
                "last_checked_on": date_str,
            }
            snapshots_dir.mkdir(parents=True, exist_ok=True)
            snap_path.write_text(normalized, encoding="utf-8")
            latest_dirty = True
            continue

        if prev.get("hash") == new_hash:
            continue

        changed_lines = diff_lines(old_text, normalized)
        country_dir = watch_dir / country
        country_dir.mkdir(parents=True, exist_ok=True)
        out_file = country_dir / f"{date_str}.json"
        payload = {
            "country": country,
            "detected_on": date_str,
            "source_id": sid,
            "url": url,
            "old_hash": prev.get("hash"),
            "new_hash": new_hash,
            "changed_lines": changed_lines,
        }
        out_file.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
        latest_sources[sid] = {
            "country": country,
            "url": url,
            "hash": new_hash,
            "last_changed_on": date_str,
            "last_checked_on": date_str,
        }
        snapshots_dir.mkdir(parents=True, exist_ok=True)
        snap_path.write_text(normalized, encoding="utf-8")
        changed.append({"country": country, "source_id": sid, "file": str(out_file)})
        latest_dirty = True

    if latest_dirty:
        watch_dir.mkdir(parents=True, exist_ok=True)
        latest["updated_on"] = date_str
        latest_path.write_text(json.dumps(latest, indent=2) + "\n", encoding="utf-8")

    report = {"date": date_str, "checked": checked, "changed": changed, "errors": errors}
    _write_summary(summary_path, report)
    return report


def main() -> int:
    ap = argparse.ArgumentParser(description="Daily official-source watcher (always exits 0)")
    ap.add_argument("--lock-file", default="sources.lock.json")
    ap.add_argument("--watch-dir", default="watch")
    ap.add_argument("--fixture-dir", default=None)
    ap.add_argument("--today", default=None)
    ap.add_argument("--timeout", type=float, default=15.0)
    ap.add_argument("--summary-file", default=None)
    args = ap.parse_args()
    try:
        report = run_watch(
            lock_path=Path(args.lock_file),
            watch_dir=Path(args.watch_dir),
            fixture_dir=Path(args.fixture_dir) if args.fixture_dir else None,
            today=args.today,
            timeout=args.timeout,
            summary_path=Path(args.summary_file) if args.summary_file else None,
        )
        print(json.dumps(report))
    except Exception as exc:
        print(json.dumps({"date": args.today or "", "checked": 0, "changed": [], "errors": [{"error": str(exc)[:200]}]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
