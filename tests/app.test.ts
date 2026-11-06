import { describe, it, expect } from "vitest";
import { buildApp } from "../src/app.js";

function ctx() {
  return buildApp();
}

describe("GET /health", () => {
  it("returns ok", async () => {
    const app = ctx();
    const r = await app.inject({ method: "GET", url: "/health" });
    expect(r.statusCode).toBe(200);
    expect(JSON.parse(r.body).status).toBe("ok");
  });
});

describe("POST /drills/outage", () => {
  it("preserves bids and passes SLO", async () => {
    const app = ctx();
    const r = await app.inject({ method: "POST", url: "/drills/outage", payload: { scenario: "region-failover" } });
    expect(r.statusCode).toBe(200);
    const body = JSON.parse(r.body);
    expect(body.bids_preserved).toBe(true);
    expect(body.passed).toBe(true);
  });
});

describe("POST /finops/anomaly", () => {
  it("flags cost anomaly above 1.5x", async () => {
    const app = ctx();
    const r = await app.inject({ method: "POST", url: "/finops/anomaly", payload: { service: "auction-api", cost_cents: 20000, baseline_cents: 10000 } });
    expect(JSON.parse(r.body).alert).toBe(true);
  });
  it("does not flag normal cost", async () => {
    const app = ctx();
    const r = await app.inject({ method: "POST", url: "/finops/anomaly", payload: { service: "auction-api", cost_cents: 11000, baseline_cents: 10000 } });
    expect(JSON.parse(r.body).alert).toBe(false);
  });
});

describe("POST /support/slo", () => {
  it("meets SLA for fast response", async () => {
    const app = ctx();
    const r = await app.inject({ method: "POST", url: "/support/slo", payload: { first_response_minutes: 30, resolution_hours: 24 } });
    expect(JSON.parse(r.body).sla_met).toBe(true);
  });
  it("fails SLA for slow support", async () => {
    const app = ctx();
    const r = await app.inject({ method: "POST", url: "/support/slo", payload: { first_response_minutes: 4000, resolution_hours: 500 } });
    expect(JSON.parse(r.body).sla_met).toBe(false);
  });
});

describe("POST /auctions/extend", () => {
  it("extends when >5% bids affected", async () => {
    const app = ctx();
    const r = await app.inject({ method: "POST", url: "/auctions/extend", payload: { bids_affected: 10, total_bids: 100 } });
    expect(JSON.parse(r.body).extend).toBe(true);
  });
  it("does not extend for minor outage", async () => {
    const app = ctx();
    const r = await app.inject({ method: "POST", url: "/auctions/extend", payload: { bids_affected: 1, total_bids: 100 } });
    expect(JSON.parse(r.body).extend).toBe(false);
  });
});
