import { inspect } from "node:util";
import { DrizzleQueryError } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";
import worker from "../index";
import { sha256Hex } from "../lib/crypto";
import type { Bindings, Env } from "../types";
import { onError } from "./on-error";

let error: MockInstance;

beforeEach(() => {
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("onError", () => {
  it.each<[string, () => Error]>([
    ["an error", () => new Error("boom")],
    ["a failed query", () => new DrizzleQueryError("select ?", ["x"], new Error("D1_ERROR"))],
    ["an HTTPException", () => new HTTPException(403, { message: "no" })],
    [
      "an HTTPException with a response of its own",
      () =>
        new HTTPException(401, {
          res: new Response("log in", { status: 401, headers: { "www-authenticate": "Bearer" } }),
        }),
    ],
  ])("answers %s, and logs it or not, as Hono's default handler does", async (_, make) => {
    const failing = () =>
      new Hono<Env>().get("/", () => {
        throw make();
      });
    const ours = await failing().onError(onError).request("/");
    const loggedByOurs = error.mock.calls.length;
    const theirs = await failing().request("/");

    expect(ours.status).toBe(theirs.status);
    expect([...ours.headers]).toEqual([...theirs.headers]);
    expect(await ours.text()).toBe(await theirs.text());
    expect(error.mock.calls.length - loggedByOurs).toBe(loggedByOurs);
  });
});

describe("the app, when D1 fails", () => {
  // Reads give `rows`, or fail like the writes do if there are none. `bound` collects the
  // values, to prove that a test did put its secret into a query.
  const failingD1 = (rows?: unknown[][]) => {
    const bound: unknown[] = [];
    const fail = () => Promise.reject(new Error("D1_ERROR: D1 DB is overloaded."));
    const statement = {
      bind: (...values: unknown[]) => {
        bound.push(...values);
        return statement;
      },
      raw: () => (rows ? Promise.resolve(rows) : fail()),
      run: fail,
    };
    return { bound, DB: { prepare: () => statement } as unknown as D1Database };
  };

  const expectSafe500 = async (res: Response, bound: unknown[], secrets: string[], sql: string) => {
    expect(bound).toEqual(expect.arrayContaining(secrets));
    expect(res.status).toBe(500);
    expect(await res.text()).toBe("Internal Server Error");
    // Only an Error object reaches Workers Logs and Issues with its call frames.
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.any(Error));
    const logged = inspect(error.mock.calls, { showHidden: true, depth: Infinity });
    for (const secret of secrets) expect(logged).not.toContain(secret);
    expect(logged).toContain("D1_ERROR: D1 DB is overloaded.");
    expect(logged).toContain(sql);
  };

  it("logs a failed session lookup without the session's hash", async () => {
    const { bound, DB } = failingD1();
    const res = await worker.fetch(
      new Request("http://localhost/api/auth/me", { headers: { cookie: "session=token" } }),
      { ORIGIN: "http://localhost", DB } as Bindings,
    );
    await expectSafe500(res, bound, [await sha256Hex("token")], 'where "session"."id" = ?');
  });

  it("logs a failed first login without the e-mail address, name and account id", async () => {
    const github: Record<string, unknown> = {
      "/login/oauth/access_token": { access_token: "t", token_type: "bearer", scope: "" },
      "/user": { id: 987654321, login: "hanako", name: "山田花子" },
      "/user/emails": [{ email: "hanako@example.test", primary: true, verified: true }],
    };
    vi.stubGlobal("fetch", async (input: Request | string) =>
      Response.json(github[new URL(typeof input === "string" ? input : input.url).pathname]),
    );
    const { bound, DB } = failingD1([]);
    const res = await worker.fetch(
      new Request("http://localhost/auth/callback/github?code=c&state=s", {
        headers: { cookie: "oauth_state=s" },
      }),
      {
        ORIGIN: "http://localhost",
        GITHUB_CLIENT_ID: "id",
        GITHUB_CLIENT_SECRET: "secret",
        DB,
      } as Bindings,
    );
    const secrets = ["hanako@example.test", "山田花子", "987654321"];
    await expectSafe500(res, bound, secrets, 'insert into "user"');
  });
});
