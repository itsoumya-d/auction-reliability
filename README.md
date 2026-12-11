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

Measured on `/usr/bin/time -p npm test`: `8 passed` (`0` German BGB checks, `1.14s`) before -> `14 passed` (`6` country-pack & German BGB checks, `623ms` / `real 1.10s`) after.

## Country Packs (`rules as of 2026-12-11`)

Every rule lives in `packs/<country>/rules.json` (pinned in `sources.lock.json`) and is selected explicitly via `country` (`"nl"` default when omitted; unknown codes raise `UnsupportedCountryError` / HTTP `400`, never guessed).

| Country | Code | Core Rules Covered | Primary Source |
|---|---|---|---|
| Netherlands (default baseline) | `nl` | Operational outage SLO (`30s`/`60s`), FinOps (`1.5x`), support SLA (`60m`/`72h`), auction extend (`5%`) | Internal operational defaults |
| Germany | `de` | BGB § 355 (`14d` / `336h` withdrawal), BGB § 357 (`14d` / `336h` refund deadline), BGB § 312g(2) Nr. 10 (online auction withdrawal scope), BGB § 327n (`14d` prorated defect refund) | `https://www.gesetze-im-internet.de/bgb/` |

### Not covered yet

- German statutory numeric seconds for infrastructure outage detection or failover SLOs (BGB §§ 327c/327n mandate prompt cure and a `14`-day prorated refund deadline rather than sub-minute Prometheus thresholds; `de` carries core operational `30s`/`60s` alert defaults).
- Cross-border VAT / reverse-charge invoice rules and non-DE EU member state consumer rules (`fr`, `uk`, `at`).

Not legal or tax advice - check the official source.

## Truthfulness

In-memory simulation with deterministic drill numbers; does not run live K8s clusters or call Catawiki production. Production outage drills require chaos tooling, load tests and multi-region failover proofs.
