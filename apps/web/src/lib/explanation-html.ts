// An explanation (解説) may carry a figure written in HTML, as a fenced block marked `run`:
//
//   ```html run
//   <div>…</div><script>…</script>
//   ```
//
// It never enters our page: it runs in the sandboxed frame of ADR-0018. A plain ```html block
// stays what it always was, a code sample.
//
// Pure (no DOM), so the cutting and the message check are unit-testable.

// Served by worker/embed/explanation-frame.ts (its test keeps the two paths equal).
export const FRAME_PATH = "/embed/explanation";

export type ExplanationSegment = { kind: "markdown" | "html"; text: string };

const HTML_BLOCK = /^```html[ \t]+run[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/gm;

export function splitExplanation(explanation: string): ExplanationSegment[] {
  const segments: ExplanationSegment[] = [];
  const pushMarkdown = (text: string) => {
    if (text.trim()) segments.push({ kind: "markdown", text: text.trim() });
  };
  let end = 0;
  for (const match of explanation.matchAll(HTML_BLOCK)) {
    pushMarkdown(explanation.slice(end, match.index));
    segments.push({ kind: "html", text: match[1] ?? "" });
    end = match.index + match[0].length;
  }
  pushMarkdown(explanation.slice(end));
  return segments;
}

// The explanation without its figures, for places that cannot run one (the copied card).
export function withoutHtml(explanation: string): string {
  return splitExplanation(explanation)
    .flatMap((s) => (s.kind === "markdown" ? [s.text] : []))
    .join("\n\n");
}

// The HTML rides in the fragment, so it is never sent to the server.
export function frameUrl(html: string): string {
  return `${FRAME_PATH}#${encodeURIComponent(html)}`;
}

// The height the frame reports for itself, or null when the message is something else. The
// sender is untrusted: only a number is taken, and it is kept within bounds.
export function reportedHeight(data: unknown): number | null {
  if (typeof data !== "object" || data === null) return null;
  const { type, height } = data as { type?: unknown; height?: unknown };
  if (type !== "explanation-frame" || typeof height !== "number" || !Number.isFinite(height)) {
    return null;
  }
  return Math.min(Math.max(Math.ceil(height), 40), 2000);
}
