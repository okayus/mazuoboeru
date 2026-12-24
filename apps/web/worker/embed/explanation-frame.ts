// The page that runs the HTML an author wrote inside an explanation (ADR-0018). It is opened
// only as an iframe, and everything in it is untrusted: the CSP below is the boundary.
//
// - `sandbox allow-scripts` (without allow-same-origin) gives the page an opaque origin, so its
//   scripts reach neither our DOM, cookies nor storage. It is in the header, not only on the
//   <iframe>, so it also holds if someone opens the URL directly.
// - `default-src 'none'` leaves no way to fetch or load anything; inline script and style, and
//   data: images, are all an author gets.

export const EXPLANATION_FRAME_PATH = "/embed/explanation";

export const EXPLANATION_FRAME_CSP = [
  "default-src 'none'",
  "script-src 'unsafe-inline'",
  "style-src 'unsafe-inline'",
  "img-src data:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
  "sandbox allow-scripts",
].join("; ");

// The HTML arrives in the fragment, which the browser never sends here. Opened as a top-level
// page it stays blank: otherwise a crafted link could show any content under our address.
export const EXPLANATION_FRAME_HTML = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>解説の図</title>
<style>
*{box-sizing:border-box}
body{margin:0;display:flow-root;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1a1a2e;line-height:1.6;overflow-wrap:anywhere}
</style>
</head>
<body>
<script>
if (window.parent !== window) {
  new ResizeObserver(function () {
    var height = document.body.getBoundingClientRect().height;
    window.parent.postMessage({ type: "explanation-frame", height: height }, "*");
  }).observe(document.body);
  document.write(decodeURIComponent(location.hash.slice(1)));
}
</script>
</body>
</html>
`;
