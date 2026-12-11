import { describe, it, expect } from "vitest";
import { buildApp } from "../src/app.js";
import { loadCountryPack, listSupportedCountries } from "../src/pack.js";

describe("Country pack loading & explicit selection", () => {
  it("lists both nl (default) and de (Germany) packs", () => {
    const countries = listSupportedCountries();
    expect(countries).toContain("nl");
    expect(countries).toContain("de");
  });

  it("DE_BGB_355_312g_online_withdrawal: loads BGB 355 (14-day withdrawal) and BGB 312g(2) Nr. 10 (online auction scope) from official sources", () => {
    // Official sources:
    // - https://www.gesetze-im-internet.de/bgb/__355.html
    // - https://www.gesetze-im-internet.de/bgb/__312g.html
    const de = loadCountryPack("de");
    expect(de.country).toBe("de");
    const withdrawal = de.rules.find((r) => r.id === "de_bgb_355_withdrawal_period");
    const scope = de.rules.find((r) => r.id === "de_bgb_312g_online_auction_scope");
    expect(withdrawal?.values.withdrawal_days).toBe(14);
    expect(withdrawal?.values.withdrawal_hours).toBe(336);
    expect(withdrawal?.source_url).toBe("https://www.gesetze-im-internet.de/bgb/__355.html");
    expect(scope?.values.public_auction_exempt).toBe(false);
    expect(scope?.source_url).toBe("https://www.gesetze-im-internet.de/bgb/__312g.html");
  });

  it("DE_BGB_327n_digital_defect_proration: enforces 14-day digital product defect prorated refund limit", () => {
    // Official source: https://www.gesetze-im-internet.de/bgb/__327n.html
    const de = loadCountryPack("de");
    const proration = de.rules.find((r) => r.id === "de_bgb_327n_outage_proration_refund");
    expect(proration?.values.proration_refund_max_days).toBe(14);
    expect(proration?.values.proration_refund_max_hours).toBe(336);
    expect(proration?.source_url).toBe("https://www.gesetze-im-internet.de/bgb/__327n.html");
  });

  it("DE_BGB_357_refund_within_14_days: POST /support/slo passes at 300h under DE pack (<= 336h statutory 14-day refund deadline) while NL fails at 300h (> 72h)", async () => {
    // Official source: https://www.gesetze-im-internet.de/bgb/__357.html
    const app = buildApp();
    const resDe = await app.inject({
      method: "POST",
      url: "/support/slo",
      payload: { first_response_minutes: 30, resolution_hours: 300, country: "de" },
    });
    expect(resDe.statusCode).toBe(200);
    const bodyDe = JSON.parse(resDe.body);
    expect(bodyDe.country).toBe("de");
    expect(bodyDe.sla_met).toBe(true);

    const resNl = await app.inject({
      method: "POST",
      url: "/support/slo",
      payload: { first_response_minutes: 30, resolution_hours: 300 },
    });
    expect(resNl.statusCode).toBe(200);
    expect(JSON.parse(resNl.body).sla_met).toBe(false);
  });

  it("DE_BGB_357_refund_past_14_days: POST /support/slo fails past 336h (14 days) under DE pack", async () => {
    // Official source: https://www.gesetze-im-internet.de/bgb/__357.html
    const app = buildApp();
    const res = await app.inject({
      method: "POST",
      url: "/support/slo",
      payload: { first_response_minutes: 30, resolution_hours: 337, country: "DE" },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.country).toBe("de");
    expect(body.sla_met).toBe(false);
  });

  it("UNKNOWN_COUNTRY_REJECTED: throws clearly and returns HTTP 400 without guessing", async () => {
    expect(() => loadCountryPack("xx")).toThrow(/Unsupported country 'xx'/);
    const app = buildApp();
    const res = await app.inject({
      method: "POST",
      url: "/support/slo",
      payload: { first_response_minutes: 30, resolution_hours: 24, country: "fr" },
    });
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.error).toMatch(/Unsupported country 'fr'/);
    expect(body.error).toMatch(/nl/);
    expect(body.error).toMatch(/de/);
  });
});
