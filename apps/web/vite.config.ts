import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    cloudflare({
      configPath: "./wrangler.jsonc",
      // With plugin 0.1.21, workerd does not start while a Service Binding names a Worker
      // that is not running, so dev needs a stand-in for each one. Never in a build, which
      // would compile it and list it for deploy next to the app.
      auxiliaryWorkers: command === "serve" ? [{ configPath: "./dev/kokemusu-stub.jsonc" }] : [],
    }),
  ],
  server: {
    port: 5173,
  },
}));
