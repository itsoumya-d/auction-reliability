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

## Truthfulness

In-memory simulation with deterministic drill numbers; does not run live K8s clusters or call Catawiki production. Production outage drills require chaos tooling, load tests and multi-region failover proofs.
