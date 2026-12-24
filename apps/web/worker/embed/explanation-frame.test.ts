import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { FRAME_PATH } from "../../src/lib/explanation-html";
import { securityHeaders } from "../middleware/security";
import type { Env } from "../types";
import { EXPLANATION_FRAME_HTML, EXPLANATION_FRAME_PATH } from "./explanation-frame";

const app = new Hono<Env>()
  .use("*", securityHeaders)
  .get(EXPLANATION_FRAME_PATH, (c) => c.html(EXPLANATION_FRAME_HTML))
  .get("/", (c) => c.text("home"));

const get = (path: string) =>
  app.request(path, {}, { ORIGIN: "https://example.com" } as unknown as Env["Bindings"]);

describe("explanation frame", () => {
  it("is opened by the client at the path the worker serves", () => {
    expect(FRAME_PATH).toBe(EXPLANATION_FRAME_PATH);
  });

  it("runs in an opaque origin, with nothing to load and only our pages around it", async () => {
    const res = await get(EXPLANATION_FRAME_PATH);
    const directives = (res.headers.get("Content-Security-Policy") ?? "").split("; ");
    expect(directives).toContain("sandbox allow-scripts");
    expect(directives).toContain("default-src 'none'");
    expect(directives).toContain("frame-ancestors 'self'");
    expect(res.headers.get("X-Frame-Options")).toBe("SAMEORIGIN");
  });

  it("does not loosen any other page", async () => {
    const res = await get("/");
    const directives = (res.headers.get("Content-Security-Policy") ?? "").split("; ");
    expect(directives).toContain("script-src 'self'");
    expect(directives).toContain("frame-ancestors 'none'");
    expect(res.headers.get("X-Frame-Options")).toBe("DENY");
  });
});
