import { afterEach, describe, expect, it, vi } from "vitest";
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

// A D1 whose reported day holds `answers` answers and nothing else. drizzle reads rows
// with raw(), and of the digest's queries only the totals one has a sum().
const dayWith = (answers: number): D1Database => {
  const statement = (sql: string) => ({
    bind: () => statement(sql),
    raw: async () => (sql.includes("sum(") ? [[answers, answers, 1]] : []),
  });
  return { prepare: statement } as unknown as D1Database;
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runScheduled", () => {
  it("a tick of any other cron never goes near kokemusu", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await runScheduled(controller("15 * * * *"), wiredEnv({ DB: dayWith(3) }));
    expect(log.mock.calls.flat().map(String).join(" ")).not.toContain("kokemusu");
  });

  it("daily tick without KOKEMUSU env skips quietly before any I/O", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await expect(
      runScheduled(controller(DAILY_DIGEST_CRON), {} as Bindings),
    ).resolves.toBeUndefined();
    expect(log.mock.calls.flat().map(String).join(" ")).toContain("[kokemusu] skipped");
  });

  // Local dev: the URL and the Service Binding are configured, but nothing signs a token.
  it("daily tick missing only the OIDC binding also skips before any I/O", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const env = wiredEnv();
    delete env.KOKEMUSU_OIDC;
    await expect(runScheduled(controller(DAILY_DIGEST_CRON), env)).resolves.toBeUndefined();
    const logged = log.mock.calls.flat().map(String).join(" ");
    expect(logged).toContain("[kokemusu] skipped");
    expect(logged).not.toContain("push failed");
  });

  it("daily tick sends the day's digest with a token signed for it", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const env = wiredEnv({ DB: dayWith(3) });
    await runScheduled(controller(DAILY_DIGEST_CRON), env);
    expect(env.KOKEMUSU_OIDC?.getToken).toHaveBeenCalledTimes(1);
    expect(env.KOKEMUSU?.fetch).toHaveBeenCalledTimes(1);
    expect(env.KOKEMUSU?.fetch).toHaveBeenCalledWith(
      "https://diary.example/api/posts",
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: `Bearer ${TOKEN}` }),
      }),
    );
    const logged = log.mock.calls.flat().map(String).join(" ");
    expect(logged).toContain("-> 201");
    expect(logged).not.toContain(TOKEN);
  });

  it("takes no token on a day with nothing to send", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const env = wiredEnv({ DB: dayWith(0) });
    await runScheduled(controller(DAILY_DIGEST_CRON), env);
    expect(log.mock.calls.flat().map(String).join(" ")).toContain(
      "[kokemusu] skipped: no activity on 2026-09-03",
    );
    expect(env.KOKEMUSU_OIDC?.getToken).not.toHaveBeenCalled();
    expect(env.KOKEMUSU?.fetch).not.toHaveBeenCalled();
  });

  it("neither throws nor sends when no token can be signed", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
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
    expect(log.mock.calls.flat().map(String).join(" ")).toContain(
      "push failed: Internal error (reference: abc)",
    );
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
