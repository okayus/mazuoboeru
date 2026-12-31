import { loadDailyActivity } from "./db/daily-digest-queries";
import { previousJstDayWindow } from "./domain/jst-day";
import { buildDailyKokemusuPost } from "./domain/kokemusu-post";
import { postWithBearer } from "./kokemusu";
import type { Bindings } from "./types";

// Cron expressions (UTC — wrangler.jsonc `triggers.crons` must list exactly these;
// the handler dispatches on the expression string in `event.cron`).
// 15:15 UTC = 00:15 JST: the daily tick fires just after the JST day closes, so the
// Daily Digest reports the completed previous day (domain/jst-day.ts, ADR-0017).
export const DAILY_DIGEST_CRON = "15 15 * * *";

export async function runScheduled(event: ScheduledController, env: Bindings): Promise<void> {
  console.log(`[cron] fired at ${new Date(event.scheduledTime).toISOString()} (${event.cron})`);
  if (event.cron === DAILY_DIGEST_CRON) await pushDailyDigest(env, event.scheduledTime);
}

// Everything the push needs from the env, or null when any piece is missing — the
// gate of ADR-0017 §5. The Service Binding is one of the pieces (補記
// 2026-09-30): kokemusu is a sibling Worker on the same workers.dev zone, which global
// fetch() cannot reach (Cloudflare error 1042 — the flag meant to lift that never
// delivered a single stone), so the request travels over env.KOKEMUSU instead. The
// URL still names the endpoint inside kokemusu; the binding only carries the request.
// `getToken` is a call, not a value: the token Cloudflare signs lives five minutes, so
// one is taken only when there is something to send (補記 2026-12-31).
// Exported for the test.
export type KokemusuWire = {
  url: string;
  getToken: () => Promise<string>;
  fetchImpl: typeof fetch;
};

export function kokemusuWire(env: Bindings): KokemusuWire | null {
  const { KOKEMUSU_URL, KOKEMUSU_OIDC, KOKEMUSU } = env;
  if (!KOKEMUSU_URL || !KOKEMUSU_OIDC || !KOKEMUSU) return null;
  return {
    url: KOKEMUSU_URL,
    getToken: () => KOKEMUSU_OIDC.getToken(),
    fetchImpl: (input, init) => KOKEMUSU.fetch(input, init),
  };
}

// Push yesterday's Daily Digest to kokemusu (ADR-0017). Nothing here may throw — kokemusu
// is an optional destination, not a dependency of the cron — so every failure goes to
// console.error, which Issues reports (wrangler.jsonc `observability.issues`). An unset
// env or binding is one too: crons fire by themselves only in production, which sets all
// three. A day without activity is not.
async function pushDailyDigest(env: Bindings, nowMs: number): Promise<void> {
  const wire = kokemusuWire(env);
  if (!wire) {
    console.error("[kokemusu] skipped: KOKEMUSU_URL / KOKEMUSU_OIDC / KOKEMUSU binding not set");
    return;
  }
  try {
    const window = previousJstDayWindow(nowMs);
    const activity = await loadDailyActivity(env, window);
    const post = buildDailyKokemusuPost({ ...activity, date: window.date }, env.ORIGIN);
    if (!post) {
      console.log(`[kokemusu] skipped: no activity on ${window.date}`);
      return;
    }
    await postWithBearer(wire.url, await wire.getToken(), post, wire.fetchImpl);
  } catch (e) {
    console.error("[kokemusu] push failed:", describeFailure(e));
  }
}

// When a query fails, drizzle throws an Error whose message is only the SQL and its
// parameters. What D1 said is in `cause`.
function describeFailure(e: unknown): string {
  if (!(e instanceof Error)) return String(e);
  return e.cause instanceof Error ? `${e.cause.message} (${e.message})` : e.message;
}
