import { expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";
import { DAILY_DIGEST_CRON } from "./cron";

// With a wrong value here the deploy still succeeds and the push fails quietly
// (ADR-0017 §5): the only symptom is a stone missing from the diary, every active day.
it("wrangler.jsonc carries the cron and the bindings the daily push depends on", () => {
  const config = unstable_readConfig({ config: "wrangler.jsonc" });
  expect(config.triggers.crons).toEqual([DAILY_DIGEST_CRON]);
  expect(config.services).toContainEqual({ binding: "KOKEMUSU", service: "kokemusu" });
  expect(config.unsafe.bindings).toContainEqual({
    name: "KOKEMUSU_OIDC",
    type: "oidc_token",
    audience: new URL(String(config.vars.KOKEMUSU_URL)).origin,
  });
});
