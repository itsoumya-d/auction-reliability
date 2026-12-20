import { describe, it, expect } from "vitest";
import { buildApp } from "../src/app.js";
import { loadCountryPack, listSupportedCountries } from "../src/pack.js";

describe("Country pack loading & explicit selection", () => {
  it("lists nl (default), de (Germany), and sg (Singapore) packs", () => {
    const countries = listSupportedCountries();
    expect(countries).toContain("nl");
    expect(countries).toContain("de");
    expect(countries).toContain("sg");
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
    expect(body.error).toMatch(/sg/);
  });

  it("SG_CPFTA_REG4_REG5_COOLING_OFF_REFUND: loads 5 business days cooling-off, 3-month extension, 60-day (1440h) refund deadline, and SGD 30,000 cap", () => {
    // Official sources:
    // - https://sso.agc.gov.sg/SL/CPFTA2003-RG1?DocDate=20241217&ProvIds=P12-
    // - https://sso.agc.gov.sg/SL/CPFTA2003-RG1?DocDate=20241217&ProvIds=P14-
    const sg = loadCountryPack("sg");
    expect(sg.country).toBe("sg");
    const coolingOff = sg.rules.find((r) => r.id === "sg_cpfta_reg4_cooling_off_period");
    const refund = sg.rules.find((r) => r.id === "sg_cpfta_reg5_refund_deadline");
    expect(coolingOff?.values.cooling_off_business_days).toBe(5);
    expect(coolingOff?.values.extended_cancellation_months).toBe(3);
    expect(coolingOff?.source_url).toBe("https://sso.agc.gov.sg/SL/CPFTA2003-RG1?DocDate=20241217&ProvIds=P12-");
    expect(refund?.values.refund_deadline_days).toBe(60);
    expect(refund?.values.max_resolution_hours).toBe(1440);
    expect(refund?.values.max_claim_sgd).toBe(30000);
    expect(refund?.source_url).toBe("https://sso.agc.gov.sg/SL/CPFTA2003-RG1?DocDate=20241217&ProvIds=P14-");
  });

  it("SG_CPFTA_S14_LEMON_LAW_6M: enforces 6-month non-conforming goods presumption under CPFTA s 14(3)", () => {
    // Official source: https://sso.agc.gov.sg/Act/CPFTA2003?ProvIds=P13-
    const sg = loadCountryPack("sg");
    const lemon = sg.rules.find((r) => r.id === "sg_cpfta_s14_lemon_law_presumption");
    expect(lemon?.values.non_conforming_presumption_months).toBe(6);
    expect(lemon?.source_url).toBe("https://sso.agc.gov.sg/Act/CPFTA2003?ProvIds=P13-");
  });

  it("SG_CPFTA_REG5_REFUND_WITHIN_60_DAYS: POST /support/slo passes at 1400h under SG pack (<= 1440h statutory 60-day refund) while NL and DE fail", async () => {
    // Official source: https://sso.agc.gov.sg/SL/CPFTA2003-RG1?DocDate=20241217&ProvIds=P14-
    const app = buildApp();
    const resSg = await app.inject({
      method: "POST",
      url: "/support/slo",
      payload: { first_response_minutes: 30, resolution_hours: 1400, country: "sg" },
    });
    expect(resSg.statusCode).toBe(200);
    const bodySg = JSON.parse(resSg.body);
    expect(bodySg.country).toBe("sg");
    expect(bodySg.sla_met).toBe(true);

    const resDe = await app.inject({
      method: "POST",
      url: "/support/slo",
      payload: { first_response_minutes: 30, resolution_hours: 1400, country: "de" },
    });
    expect(JSON.parse(resDe.body).sla_met).toBe(false);
  });

  it("SG_CPFTA_REG5_REFUND_PAST_60_DAYS: POST /support/slo fails past 1440h (60 days) under SG pack", async () => {
    // Official source: https://sso.agc.gov.sg/SL/CPFTA2003-RG1?DocDate=20241217&ProvIds=P14-
    const app = buildApp();
    const res = await app.inject({
      method: "POST",
      url: "/support/slo",
      payload: { first_response_minutes: 30, resolution_hours: 1441, country: "SG" },
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.country).toBe("sg");
    expect(body.sla_met).toBe(false);
  });
});
