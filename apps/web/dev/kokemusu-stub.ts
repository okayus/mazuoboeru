// What the KOKEMUSU Service Binding reaches under `vite dev`. It forwards nothing and
// answers with an error, so a local push neither lands in the real diary nor looks
// delivered. worker/kokemusu.ts logs the body of a non-2xx response, hence the text.
export default {
  fetch: () =>
    new Response("local stub (apps/web/dev/kokemusu-stub.ts): nothing was sent to kokemusu", {
      status: 501,
    }),
} satisfies ExportedHandler;
