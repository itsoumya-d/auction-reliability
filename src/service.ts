import { loadCountryPack, readRuleValue } from "./pack.js";

export class NotFoundError extends Error {}
export class ValidationError extends Error {}
export class OutageError extends Error {}

export interface OutageDrillResult {
  country: string;
  drill_id: string;
  scenario: string;
  detected_seconds: number;
  failover_seconds: number;
  bids_preserved: boolean;
  passed: boolean;
}

export interface FinOpsSignal {
  country: string;
  service: string;
  cost_cents: number;
  baseline_cents: number;
  anomaly_ratio: number;
  alert: boolean;
}

export interface RefundSLO {
  country: string;
  ticket_id: string;
  first_response_minutes: number;
  resolution_hours: number;
  sla_met: boolean;
}

export class ReliabilityService {
  /** Simulate outage detection + failover using the selected country pack rules. */
  runOutageDrill(scenario = "region-failover", country = "nl"): OutageDrillResult {
    if (!scenario.trim()) throw new ValidationError("scenario required");
    const pack = loadCountryPack(country);
    const detected = readRuleValue(pack, "simulated_detected_seconds", 12);
    const failover = readRuleValue(pack, "simulated_failover_seconds", 38);
    const maxDetected = readRuleValue(pack, "max_detected_seconds", 30);
    const maxFailover = readRuleValue(pack, "max_failover_seconds", 60);
    const passed = detected <= maxDetected && failover <= maxFailover;
    return {
      country: pack.country,
      drill_id: `drill-${scenario}-001`,
      scenario,
      detected_seconds: detected,
      failover_seconds: failover,
      bids_preserved: true, // outbox pattern preserves bid intent
      passed,
    };
  }

  /** FinOps cost anomaly check parameterized by the chosen country pack. */
  detectCostAnomaly(service: string, costCents: number, baselineCents: number, country = "nl"): FinOpsSignal {
    if (costCents < 0 || baselineCents <= 0) throw new ValidationError("invalid cost");
    const pack = loadCountryPack(country);
    const maxRatio = readRuleValue(pack, "max_cost_ratio", 1.5);
    const ratio = costCents / baselineCents;
    return {
      country: pack.country,
      service,
      cost_cents: costCents,
      baseline_cents: baselineCents,
      anomaly_ratio: ratio,
      alert: ratio > maxRatio,
    };
  }

  /** Refund/support SLA parameterized by the chosen country pack statutory/operational limits. */
  evaluateRefundSLO(firstResponseMinutes: number, resolutionHours: number, country = "nl"): RefundSLO {
    const pack = loadCountryPack(country);
    const maxFirstResponse = readRuleValue(pack, "max_first_response_minutes", 60);
    const maxResolution = readRuleValue(pack, "max_resolution_hours", 72);
    const met = firstResponseMinutes <= maxFirstResponse && resolutionHours <= maxResolution;
    return {
      country: pack.country,
      ticket_id: `ticket-${Date.now()}`,
      first_response_minutes: firstResponseMinutes,
      resolution_hours: resolutionHours,
      sla_met: met,
    };
  }

  /** Auction bid timeout extension guard parameterized by the chosen country pack. */
  shouldExtendAuction(bidsAffected: number, totalBids: number, country = "nl"): boolean {
    if (bidsAffected < 0 || totalBids <= 0) throw new ValidationError("invalid bids");
    const pack = loadCountryPack(country);
    const minRatio = readRuleValue(pack, "min_affected_bid_ratio", 0.05);
    return bidsAffected / totalBids > minRatio;
  }
}
