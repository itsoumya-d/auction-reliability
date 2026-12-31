import Fastify from "fastify";
import { checkPackFreshness, UnsupportedCountryError } from "./pack.js";
import { ReliabilityService, ValidationError } from "./service.js";

export function buildApp() {
  const app = Fastify();
  const svc = new ReliabilityService();

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof UnsupportedCountryError || err instanceof ValidationError) {
      return reply.status(400).send({ error: err.message });
    }
    throw err;
  });

  app.get("/health", async () => {
    const freshness = checkPackFreshness(undefined, { warn: (msg) => console.warn(msg) });
    return { status: "ok", service: "auction-reliability", freshness };
  });

  app.post<{ Body: { scenario?: string; country?: string } }>("/drills/outage", async (req) => {
    try {
      return svc.runOutageDrill(req.body?.scenario ?? "region-failover", req.body?.country ?? "nl");
    } catch (e) {
      if (e instanceof Error && e.message.includes("scenario")) {
        return { error: e.message };
      }
      throw e;
    }
  });

  app.post<{ Body: { service: string; cost_cents: number; baseline_cents: number; country?: string } }>(
    "/finops/anomaly",
    async (req) => {
      const { service, cost_cents, baseline_cents, country } = req.body;
      return svc.detectCostAnomaly(service, cost_cents, baseline_cents, country ?? "nl");
    }
  );

  app.post<{ Body: { first_response_minutes: number; resolution_hours: number; country?: string } }>(
    "/support/slo",
    async (req) => {
      return svc.evaluateRefundSLO(req.body.first_response_minutes, req.body.resolution_hours, req.body?.country ?? "nl");
    }
  );

  app.post<{ Body: { bids_affected: number; total_bids: number; country?: string } }>(
    "/auctions/extend",
    async (req) => {
      return { extend: svc.shouldExtendAuction(req.body.bids_affected, req.body.total_bids, req.body?.country ?? "nl") };
    }
  );

  return app;
}
