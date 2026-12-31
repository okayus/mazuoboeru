import { format } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";
import { postWithBearer } from "./kokemusu";

const PAYLOAD = {
  body: "- 回答: 1問",
  tags: ["まず覚える", "Docker"],
  kind: "both" as const,
  firstDay: "2026-09-03",
};
const TOKEN = "header.payload.signature";

type FetchCall = { input: string; init: RequestInit };

// Capture-and-respond fetch double (the boundary takes fetchImpl for exactly this).
function fetchDouble(respond: () => Promise<Response>): { impl: typeof fetch; calls: FetchCall[] } {
  const calls: FetchCall[] = [];
  const impl = (async (input: unknown, init?: unknown) => {
    calls.push({ input: String(input), init: (init ?? {}) as RequestInit });
    return respond();
  }) as typeof fetch;
  return { impl, calls };
}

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
  expect(printed).not.toContain(PAYLOAD.body);
});

describe("postWithBearer", () => {
  it("POSTs the JSON payload with exactly Bearer + content-type", async () => {
    const { impl, calls } = fetchDouble(async () => new Response(null, { status: 201 }));

    const status = await postWithBearer("https://diary.example", TOKEN, PAYLOAD, impl);

    expect(status).toBe(201);
    expect(calls).toHaveLength(1);
    const call = calls[0] as FetchCall;
    expect(call.input).toBe("https://diary.example/api/posts");
    expect(call.init.method).toBe("POST");
    expect(call.init.headers).toEqual({
      authorization: `Bearer ${TOKEN}`,
      "content-type": "application/json",
    });
    expect(call.init.redirect).toBe("manual");
    expect(JSON.parse(String(call.init.body))).toEqual(PAYLOAD);
    expect(text(log)).toContain("201");
    expect(error).not.toHaveBeenCalled();
  });

  it("normalizes a trailing slash in the base URL", async () => {
    const { impl, calls } = fetchDouble(async () => new Response(null, { status: 201 }));
    await postWithBearer("https://diary.example/", TOKEN, PAYLOAD, impl);
    expect((calls[0] as FetchCall).input).toBe("https://diary.example/api/posts");
  });

  it.each([302, 401, 500])("resolves (never throws) on a %i and reports it", async (status) => {
    const { impl } = fetchDouble(async () => new Response(null, { status }));
    await expect(postWithBearer("https://diary.example", TOKEN, PAYLOAD, impl)).resolves.toBe(
      status,
    );
    expect(text(error)).toContain(`-> ${status}`);
  });

  it("logs what the far end said on a non-2xx, so a platform error names itself", async () => {
    // Cloudflare's same-zone Worker-to-Worker refusal: a 404 whose body is the only clue.
    const { impl } = fetchDouble(async () => new Response("error code: 1042\n", { status: 404 }));

    await expect(postWithBearer("https://diary.example", TOKEN, PAYLOAD, impl)).resolves.toBe(404);

    expect(text(error)).toContain("404 error code: 1042");
  });

  it("keeps the logged response short and on one line", async () => {
    const long = `${"x".repeat(500)}\nsecond line`;
    const { impl } = fetchDouble(async () => new Response(long, { status: 400 }));

    await postWithBearer("https://diary.example", TOKEN, PAYLOAD, impl);

    const line = String(error.mock.calls.at(-1)?.[0]);
    expect(line).not.toContain("\n");
    expect(line.length).toBeLessThan(220);
  });

  it("resolves null (never throws) when the network itself fails", async () => {
    const impl = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(postWithBearer("https://diary.example", TOKEN, PAYLOAD, impl)).resolves.toBeNull();
    expect(text(error)).toContain("push failed: fetch failed");
  });
});
