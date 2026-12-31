# Notes: readrulevalue

Looks up numeric or boolean rule values sequentially across a country rule pack and returns the first match or a caller-provided fallback, matching `readRuleValue` in `src/pack.ts`.

## Design decisions

1. Standard-library-only structs (`CountryRule`, `CountryPack`) mirror the exact JSON pack schema with zero external dependencies and no file, network, or clock access.
2. Slice iteration preserves rule declaration order so duplicate keys always resolve to the first rule in the pack, matching the TypeScript `for...of` loop.
3. Explicit `ErrInvalidFallback` guards unsupported fallback types while still returning zero, negative, unicode, and max-safe-integer rule matches unchanged.

## Interviewer questions

1. Q: Why validate the fallback type instead of accepting any value?
   A: The TypeScript signature constrains `fallback` to `number | boolean`; checking the type at runtime in Go prevents silent schema drift when callers decode untyped JSON.
2. Q: How do you handle duplicate rule keys across multiple entries in a pack?
   A: The loop scans `pack.Rules` in order and returns the first map hit, matching the original function exactly, and `TestDuplicateKeyOrderFirstRuleWins` verifies this invariant.
3. Q: How is parity checked against the TypeScript implementation?
   A: `scripts/native_fixtures.mjs` runs the original `readRuleValue` on 12 normal and edge-case inputs to generate `fixtures/readrulevalue.json`, and `TestParityWithTheOriginalOnEveryCase` asserts identical outputs.
