// Runs the original `readRuleValue` of this repo and writes fixtures/readrulevalue.json.
// The Go core in go/readrulevalue must give the same answer for every case.
import { mkdirSync, writeFileSync } from "node:fs";
import * as original from "../src/pack.ts";

const readRuleValue = original.readRuleValue ?? original.default?.readRuleValue;

const samplePack = {
  country: "nl",
  name: "Netherlands",
  checked_on: "2026-12-30",
  rules: [
    { id: "r1", what: "Alert threshold", values: { alert_seconds: 30, enabled: true, max_retries: 5 }, source_url: "https://example.org/r1", checked_on: "2026-12-30" },
    { id: "r2", what: "Zero and unicode", values: { zero_grace: 0, limit_timeout: 9007199254740991, negative_offset: -10, "clé_日本語": 42, dup_key: 100 }, source_url: "https://example.org/r2", checked_on: "2026-12-30" },
    { id: "r3", what: "Second dup", values: { dup_key: 999, strict_mode: false }, source_url: "https://example.org/r3", checked_on: "2026-12-30" },
  ],
};

// Each case: ["short_name", [first argument, second argument, ...]].
const CASES = [
  ["lookup_int", [samplePack, "alert_seconds", 60]],
  ["lookup_bool_true", [samplePack, "enabled", false]],
  ["lookup_bool_false", [samplePack, "strict_mode", true]],
  ["lookup_retries", [samplePack, "max_retries", 1]],
  ["fallback_int", [samplePack, "missing_numeric", 77]],
  ["fallback_bool", [samplePack, "missing_flag", true]],
  ["empty_key_uses_fallback", [samplePack, "", 15]],
  ["zero_value_found", [samplePack, "zero_grace", 99]],
  ["limit_max_safe_int", [samplePack, "limit_timeout", 0]],
  ["negative_value_found", [samplePack, "negative_offset", 5]],
  ["unicode_key_lookup", [samplePack, "clé_日本語", 0]],
  ["duplicate_key_first_wins", [samplePack, "dup_key", 0]],
];

// Calls the original function with the arguments of one case.
function call(args) {
  return readRuleValue(...args);
}

const cases = CASES.map(([name, args]) => {
  const given = JSON.parse(JSON.stringify(args));
  try {
    return { name, args: given, expected: call(args) ?? null };
  } catch (error) {
    return { name, args: given, error: error.name };
  }
});
const data = { unit: "readrulevalue", source: "src/pack.ts:readRuleValue", cases };
mkdirSync(new URL("../fixtures/", import.meta.url), { recursive: true });
writeFileSync(new URL("../fixtures/readrulevalue.json", import.meta.url), JSON.stringify(data, null, 2) + "\n");
process.stdout.write(`${cases.length} cases written to fixtures/readrulevalue.json\n`);
