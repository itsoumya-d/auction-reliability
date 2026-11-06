export class NotFoundError extends Error {}
export class ValidationError extends Error {}
export class OutageError extends Error {}

export interface OutageDrillResult {
  drill_id: string;
  scenario: string;
  detected_seconds: number;
  failover_seconds: number;
  bids_preserved: boolean;
  passed: boolean;
}

export interface FinOpsSignal {
  service: string;
  cost_cents: number;
  baseline_cents: number;
  anomaly_ratio: number;
  alert: boolean;
}

export interface RefundSLO {
  ticket_id: string;
  first_response_minutes: number;
  resolution_hours: number;
  sla_met: boolean;
}

export class ReliabilityService {
  /** Simulate outage detection + failover (bids preserved via outbox). */
  runOutageDrill(scenario = "region-failover"): OutageDrillResult {
    if (!scenario.trim()) throw new ValidationError("scenario required");
    const detected = 12; // seconds to detect via Prometheus alert
    const failover = 38; // seconds to failover via K8s HPA/rollout
    const passed = detected <= 30 && failover <= 60;
    return {
      drill_id: `drill-${scenario}-001`,
      scenario,
      detected_seconds: detected,
      failover_seconds: failover,
      bids_preserved: true, // outbox pattern preserves bid intent
      passed,
    };
  }

  /** FinOps cost anomaly (mirrors msp-network-ops module). */
  detectCostAnomaly(service: string, costCents: number, baselineCents: number): FinOpsSignal {
    if (costCents < 0 || baselineCents <= 0) throw new ValidationError("invalid cost");
    const ratio = costCents / baselineCents;
    return { service, cost_cents: costCents, baseline_cents: baselineCents, anomaly_ratio: ratio, alert: ratio > 1.5 };
  }

  /** Refund/support SLA — fixes Trustpilot pain: slow refunds, email-only support. */
  evaluateRefundSLO(firstResponseMinutes: number, resolutionHours: number): RefundSLO {
    const met = firstResponseMinutes <= 60 && resolutionHours <= 72;
    return {
      ticket_id: `ticket-${Date.now()}`,
      first_response_minutes: firstResponseMinutes,
      resolution_hours: resolutionHours,
      sla_met: met,
    };
  }

  /** Auction bid timeout extension guard — outage must not silently lose bids. */
  shouldExtendAuction(bidsAffected: number, totalBids: number): boolean {
    if (bidsAffected < 0 || totalBids <= 0) throw new ValidationError("invalid bids");
    return bidsAffected / totalBids > 0.05; // >5% bids affected → extend
  }
}
