import { defineConfig } from "vitest/config";

// Pure-function unit tests — worker domain logic + client-side pure utils (e.g. src/lib) —
// and static-markup tests of the dashboard's hand-written SVG charts (src/views/Study*.test.tsx:
// renderToStaticMarkup, so their geometry is locked without a browser). No Cloudflare runtime
// and no DOM; component behavior is covered by Playwright e2e (cloudflare-workers-e2e-playwright).
export default defineConfig({
  test: {
    include: ["worker/**/*.test.ts", "src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
