import Fastify from "fastify";
import { ReliabilityService } from "./service.js";

export function buildApp() {
  const app = Fastify();
  const svc = new ReliabilityService();

  app.get("/health", async () => ({ status: "ok", service: "auction-reliability" }));

  app.post<{ Body: { scenario?: string } }>("/drills/outage", async (req) => {
    try {
      return svc.runOutageDrill(req.body?.scenario ?? "region-failover");
    } catch (e) {
      if (e instanceof Error && e.message.includes("scenario")) {
        return { error: e.message };
      }
      throw e;
    }
  });

  app.post<{ Body: { service: string; cost_cents: number; baseline_cents: number } }>("/finops/anomaly", async (req) => {
    const { service, cost_cents, baseline_cents } = req.body;
    return svc.detectCostAnomaly(service, cost_cents, baseline_cents);
  });

  app.post<{ Body: { first_response_minutes: number; resolution_hours: number } }>("/support/slo", async (req) => {
    return svc.evaluateRefundSLO(req.body.first_response_minutes, req.body.resolution_hours);
  });

  app.post<{ Body: { bids_affected: number; total_bids: number } }>("/auctions/extend", async (req) => {
    return { extend: svc.shouldExtendAuction(req.body.bids_affected, req.body.total_bids) };
  });

  return app;
}
