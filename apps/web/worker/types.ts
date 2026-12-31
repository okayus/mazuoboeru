import type { Scope } from "./auth/scopes";
import type { User } from "./db/schema";

export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  RP_ID: string;
  ORIGIN: string;
  // Secrets (wrangler secret put in prod; .dev.vars in dev). Referenced by name only.
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  PAT_PEPPER?: string;
  // Dogfooding creator gate: comma/space-separated emails allowed to create/publish
  // quizzes. Empty/absent => gate OFF (open). Worker Secret in prod; .dev.vars locally.
  // Temporary single-user gate, NOT the public-launch per-user write rate limit
  // (docs/project-status.md). Consumed by requireCreator via domain/creator-allowlist.
  ALLOWED_CREATORS?: string;
  // Daily Digest push to kokemusu (ADR-0017): the receiving diary's base URL and the
  // binding that signs this Worker's identity token for it. The URL is a committed
  // `vars` entry (not a secret — it is the author's own public hostname), blanked by
  // .dev.vars locally; KOKEMUSU_OIDC is an `unsafe` binding (補記 2026-12-31), typed by
  // hand because the installed workers-types has no `OidcTokenBinding`. The request
  // itself travels over the KOKEMUSU Service Binding (wrangler.jsonc `services`,
  // ADR-0017 補記 2026-09-30): kokemusu is a sibling Worker on the same workers.dev
  // zone, which global fetch() cannot reach (Cloudflare error 1042). Any of the three
  // absent (local dev, e2e, preview) => the push is skipped entirely.
  KOKEMUSU_URL?: string;
  KOKEMUSU_OIDC?: { getToken(): Promise<string> };
  KOKEMUSU?: Fetcher;
  // Per-IP rate limiter for the unauthenticated OAuth routes. Provisioned as an
  // `unsafe` ratelimit binding in wrangler.jsonc (wrangler 3.x has no top-level
  // `ratelimits` key). `RateLimit` is a global @cloudflare/workers-types type.
  // Optional: absent in local dev, so the middleware fails open.
  AUTH_RATE_LIMITER?: RateLimit;
  // Add more bindings (KV, etc.) as needed. Every other worker file imports from here — don't re-declare the type.
};

export type AuthMethod = "session" | "pat";

// Hono context variables. `user` is set by the auth middleware when a request is
// authenticated; read it via requireUser(c) after requireAuth, never assume it.
// `scopes` is populated for PAT-authenticated requests (sessions have full access).
export type Variables = {
  user?: User;
  authMethod?: AuthMethod;
  scopes?: Scope[];
};

// The shape every Hono instance/handler in this worker is typed against.
export type Env = { Bindings: Bindings; Variables: Variables };
