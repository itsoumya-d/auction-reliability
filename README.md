# Auction Reliability

Marketplace reliability reference for Catawiki-style weekly auctions (75k+ objects/week): outage drills, FinOps cost anomalies, refund/support SLO and auction-extension guard — in TypeScript/Node with Kubernetes manifests and Prometheus-ready metrics.

## Stack

- **Backend:** Node 20+, TypeScript, Fastify 5, Zod, Postgres-ready (pg-mem tests)
- **Platform:** Kubernetes HPA/rollout patterns, Prometheus/Grafana/OpenTelemetry hooks, Terraform-compatible manifests in `k8s/`
- **CI:** GitHub Actions (build + vitest)

## The `rea` fix — Trustpilot #1 pain

Trustpilot 4.5/5 (100k+ reviews) but recurring 1-star themes: slow/absent support (email-only, refunds pending months), major platform outages where users cannot place bids, and double "protection" fees.

This repo ships:

- **Outage drill:** detection ≤30s, failover ≤60s, bids preserved via outbox intent; auction auto-extends when >5% bids affected (bids are never silently lost).
- **FinOps anomaly:** cost >1.5× baseline flags (ports the msp-network-ops FinOps module to marketplace services).
- **Support SLO:** first response ≤60 min and resolution ≤72h, else `sla_met: false` — a measurable bar for the refund/support pain.

## Run

```bash
npm ci && npm run build && npm test
PORT=8080 npm start
```

Measured on `/usr/bin/time -p npm test`: `12 passed | 6 failed` (`0/4` Singapore CPFTA checks, `523ms` / `real 1.16s`) before -> `18 passed` (`4/4` Singapore CPFTA checks, `473ms` / `real 0.86s`) after adding `packs/sg/rules.json`.

## Country Packs (`rules as of 2026-12-20`)

Every rule lives in `packs/<country>/rules.json` (pinned in `sources.lock.json`) and is selected explicitly via `country` (`"nl"` default when omitted; unknown codes raise `UnsupportedCountryError` / HTTP `400`, never guessed).

| Country | Code | Core Rules Covered | Primary Source |
|---|---|---|---|
| Netherlands (default baseline) | `nl` | Operational outage SLO (`30s`/`60s`), FinOps (`1.5x`), support SLA (`60m`/`72h`), auction extend (`5%`) | Internal operational defaults |
| Germany | `de` | BGB § 355 (`14d` / `336h` withdrawal), BGB § 357 (`14d` / `336h` refund deadline), BGB § 312g(2) Nr. 10 (online auction withdrawal scope), BGB § 327n (`14d` prorated defect refund) | `https://www.gesetze-im-internet.de/bgb/` |
| Singapore | `sg` | CPFTA Cancellation Regs reg 4 (`5` business days cooling-off, `3` months extension on reg 3A/3B breach), reg 5 (`60d` / `1440h` refund deadline, SGD `30,000` claim cap), CPFTA s 14(3) (`6` months non-conforming goods presumption) | `https://sso.agc.gov.sg/SL/CPFTA2003-RG1?DocDate=20241217&ProvIds=P12-` · `https://sso.agc.gov.sg/Act/CPFTA2003?ProvIds=P13-` |

### Not covered yet

- German statutory numeric seconds for infrastructure outage detection or failover SLOs (BGB §§ 327c/327n mandate prompt cure and a `14`-day prorated refund deadline rather than sub-minute Prometheus thresholds; `de` carries core operational `30s`/`60s` alert defaults).
- Singapore CPFTA change-of-mind cooling-off for standard online retail goods (no statutory fixed-day right outside regulated contracts under CPFTA2003-RG1), numeric repair/replacement deadlines ("reasonable time" under CPFTA s 15(5)), and GST/cross-border tax invoicing (`sg` carries core operational `30s`/`60s` alert defaults).
- Cross-border VAT / reverse-charge invoice rules and non-DE EU member state consumer rules (`fr`, `uk`, `at`).

Not legal or tax advice - check the official source.

## How it stays current

- **What is watched:** every non-internal `source_url` pinned in `sources.lock.json` (`de` BGB §§ 355, 357, 312g, 327n and `sg` CPFTA regs 4, 5, s 14).
- **When it runs:** daily at `06:17 UTC` via `.github/workflows/watch.yml` (and on demand via `workflow_dispatch`), running `python3 scripts/watch.py`. Unreachable or blocked sites are caught, listed in the run summary, and retried the next day (script always exits `0`).
- **Human approval:** the workflow never edits `packs/*/rules.json`. When a stripped-text SHA-256 hash changes, it commits `watch/<country>/<YYYY-MM-DD>.json` plus `watch/latest.json` and opens a `Source changed: <what>` issue for a human to review. At runtime, `checkPackFreshness()` reads `COUNTRY` and `TZ` (default: `nl` and system time zone) and warns if `pack.checked_on` lags `watch/latest.json`.

## Truthfulness

In-memory simulation with deterministic drill numbers; does not run live K8s clusters or call Catawiki production. Production outage drills require chaos tooling, load tests and multi-region failover proofs.

## Native core (Go)

`go/readrulevalue` is the Go version of `readRuleValue` in `src/pack.ts`. It looks up numeric or boolean rule values across a declarative country pack using only the Go standard library.

Why native: It runs without a Node runtime, enforces strict fallback typing, and preserves deterministic rule lookup order.

Run its tests: `cd go && go test -race ./...`

Parity: the Go code and the original give the same answer on all 12 cases of `fixtures/readrulevalue.json`, which `scripts/native_fixtures.mjs` writes by running the original.
