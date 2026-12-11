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

export class UnsupportedCountryError extends Error {}

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(MODULE_DIR, "..");
const PACKS_DIR = path.join(REPO_ROOT, "packs");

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

/** Looks up numeric/boolean rule values across a pack by rule id prefix or field name. */
export function readRuleValue<T extends number | boolean>(pack: CountryPack, key: string, fallback: T): T {
  for (const rule of pack.rules) {
    if (key in rule.values) {
      return rule.values[key] as T;
    }
  }
  return fallback;
}
