import { expect, it } from "vitest";
import { unstable_readConfig } from "wrangler";
import { DAILY_DIGEST_CRON } from "./cron";

// A deploy can succeed with any of these wrong. A wrong binding then fails the push, which
// Issues reports; a wrong cron never starts it, which nothing in this repo reports.
it("wrangler.jsonc carries what the daily push depends on, and Issues to report it", () => {
  const config = unstable_readConfig({ config: "wrangler.jsonc" });
  expect(config.triggers.crons).toEqual([DAILY_DIGEST_CRON]);
  expect(config.services).toContainEqual({ binding: "KOKEMUSU", service: "kokemusu" });
  expect(config.oidc_tokens).toContainEqual({
    binding: "KOKEMUSU_OIDC",
    audience: new URL(String(config.vars.KOKEMUSU_URL)).origin,
  });
  expect(config.observability?.issues?.enabled).toBe(true);
});

// Without this binding the middleware lets every request through, and logs nothing.
it("wrangler.jsonc declares the rate limiter that the OAuth routes read", () => {
  const { ratelimits } = unstable_readConfig({ config: "wrangler.jsonc" });
  expect(ratelimits.map((limiter) => limiter.name)).toContain("AUTH_RATE_LIMITER");
});
