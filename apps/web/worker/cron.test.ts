import { format } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";
import { DAILY_DIGEST_CRON, kokemusuWire, runScheduled } from "./cron";
import type { KokemusuWire } from "./cron";
import type { Bindings } from "./types";

const controller = (cron: string): ScheduledController =>
  ({
    cron,
    scheduledTime: Date.parse("2026-09-03T15:15:00Z"),
    noRetry: () => {},
  }) as ScheduledController;

const TOKEN = "header.payload.signature";
const IN_EVERY_BODY = "回答";

// Everything kokemusuWire asks for, but no DB unless a test adds one: reaching the
// query without it throws, and "push failed" is logged. So a test that sees "skipped"
// also proves the guard order — the push bails BEFORE any I/O is attempted.
// kokemusu answers a macrotask late: with an instant answer, a send that nobody awaits
// would pass here, while the runtime drops it once runScheduled resolves.
const wiredEnv = (overrides: Partial<Bindings> = {}): Bindings =>
  ({
    KOKEMUSU_URL: "https://diary.example",
    KOKEMUSU_OIDC: { getToken: vi.fn(async () => TOKEN) },
    KOKEMUSU: {
      fetch: vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        return new Response(null, { status: 201 });
      }),
    },
    ...overrides,
  }) as Bindings;

// A D1 that answers each statement with `rows(sql)`. drizzle reads rows with raw().
const d1 = (rows: (sql: string) => unknown[][]): D1Database => {
  const statement = (sql: string) => ({
    bind: () => statement(sql),
    raw: async () => rows(sql),
  });
  return { prepare: statement } as unknown as D1Database;
};

// A D1 whose reported day holds `answers` answers and nothing else: of the digest's
// queries only the totals one has a sum().
const dayWith = (answers: number): D1Database =>
  d1((sql) => (sql.includes("sum(") ? [[answers, answers, 1]] : []));

// Which channel a line is on matters: Issues reports every console.error, but not a plain
// console.log line. format() is what the console prints, contents of objects included.
let log: MockInstance;
let error: MockInstance;
const text = (channel: MockInstance) =>
  channel.mock.calls.map((args) => format(...args)).join("\n");

beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {});
  error = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  const printed = text(log) + text(error);
  vi.restoreAllMocks();
  expect(printed).not.toContain(TOKEN);
  expect(printed).not.toContain(IN_EVERY_BODY);
});

describe("runScheduled", () => {
  it("a tick of any other cron never goes near kokemusu", async () => {
    await runScheduled(controller("15 * * * *"), wiredEnv({ DB: dayWith(3) }));
    expect(text(log)).not.toContain("kokemusu");
    expect(error).not.toHaveBeenCalled();
  });

  it("daily tick without KOKEMUSU env skips before any I/O and reports it", async () => {
    await expect(
      runScheduled(controller(DAILY_DIGEST_CRON), {} as Bindings),
    ).resolves.toBeUndefined();
    expect(text(error)).toContain("[kokemusu] skipped");
  });

  it("daily tick missing only the OIDC binding also skips before any I/O", async () => {
    const env = wiredEnv();
    delete env.KOKEMUSU_OIDC;
    await expect(runScheduled(controller(DAILY_DIGEST_CRON), env)).resolves.toBeUndefined();
    expect(text(error)).toContain("[kokemusu] skipped");
    expect(text(error)).not.toContain("push failed");
  });

  it("daily tick sends the day's digest with a token signed for it", async () => {
    const env = wiredEnv({ DB: dayWith(3) });
    await runScheduled(controller(DAILY_DIGEST_CRON), env);
    expect(env.KOKEMUSU_OIDC?.getToken).toHaveBeenCalledTimes(1);
    expect(env.KOKEMUSU?.fetch).toHaveBeenCalledTimes(1);
    expect(env.KOKEMUSU?.fetch).toHaveBeenCalledWith(
      "https://diary.example/api/posts",
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: `Bearer ${TOKEN}` }),
        body: expect.stringContaining(IN_EVERY_BODY),
      }),
    );
    expect(text(log)).toContain("-> 201");
    expect(error).not.toHaveBeenCalled();
  });

  it("takes no token on a day with nothing to send", async () => {
    const env = wiredEnv({ DB: dayWith(0) });
    await runScheduled(controller(DAILY_DIGEST_CRON), env);
    expect(text(log)).toContain("[kokemusu] skipped: no activity on 2026-09-03");
    expect(error).not.toHaveBeenCalled();
    expect(env.KOKEMUSU_OIDC?.getToken).not.toHaveBeenCalled();
    expect(env.KOKEMUSU?.fetch).not.toHaveBeenCalled();
  });

  // Local dev ends here when KOKEMUSU_URL is set: the binding exists, but nothing signs a
  // token.
  it("neither throws nor sends when no token can be signed", async () => {
    const env = wiredEnv({
      DB: dayWith(3),
      KOKEMUSU_OIDC: {
        getToken: async () => {
          throw new Error("Internal error (reference: abc)");
        },
      },
    });
    await expect(runScheduled(controller(DAILY_DIGEST_CRON), env)).resolves.toBeUndefined();
    expect(env.KOKEMUSU?.fetch).not.toHaveBeenCalled();
    expect(text(error)).toContain("push failed: Internal error (reference: abc)");
  });

  it("neither throws nor sends when the query fails, and logs what D1 said", async () => {
    const env = wiredEnv({
      DB: d1(() => {
        throw new Error("D1_ERROR: no such table: answer: SQLITE_ERROR");
      }),
    });
    await expect(runScheduled(controller(DAILY_DIGEST_CRON), env)).resolves.toBeUndefined();
    expect(env.KOKEMUSU?.fetch).not.toHaveBeenCalled();
    expect(text(error)).toContain("push failed: D1_ERROR: no such table: answer: SQLITE_ERROR");
  });
});

// The transport (ADR-0017 補記 2026-09-30): the push must go over the Service Binding,
// never global fetch() — a sibling Worker on the same zone is unreachable that way.
describe("kokemusuWire", () => {
  it("sends through the binding's fetch, not the global one", async () => {
    const globalFetch = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("global fetch must not be used"));
    const bindings = wiredEnv();
    const wire = kokemusuWire(bindings) as KokemusuWire;
    expect(wire).not.toBeNull();
    expect(wire.url).toBe("https://diary.example");
    await expect(wire.getToken()).resolves.toBe(TOKEN);

    const res = await wire.fetchImpl("https://diary.example/api/posts", { method: "POST" });

    expect(res.status).toBe(201);
    expect(bindings.KOKEMUSU?.fetch).toHaveBeenCalledWith("https://diary.example/api/posts", {
      method: "POST",
    });
    expect(globalFetch).not.toHaveBeenCalled();
  });

  it.each(["KOKEMUSU_URL", "KOKEMUSU_OIDC", "KOKEMUSU"] as const)(
    "is null without %s",
    (missing) => {
      const bindings = wiredEnv();
      delete bindings[missing];
      expect(kokemusuWire(bindings)).toBeNull();
    },
  );

  it("treats an empty URL as unset", () => {
    expect(kokemusuWire(wiredEnv({ KOKEMUSU_URL: "" }))).toBeNull();
  });
});
