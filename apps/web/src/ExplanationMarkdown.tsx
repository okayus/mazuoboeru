import { useEffect, useRef, useState } from "react";
import { QuizMarkdown } from "./QuizMarkdown";
import { frameUrl, reportedHeight, splitExplanation } from "./lib/explanation-html";

function HtmlFrame({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(400);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      // The frame's origin is opaque ("null"), so the window is what identifies it.
      if (e.source !== frame.current?.contentWindow) return;
      const next = reportedHeight(e.data);
      if (next !== null) setHeight(next);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // NEVER add allow-same-origin: the frame is served from our own origin, so its scripts would
  // then act as the signed-in reader (ADR-0018).
  return (
    <iframe
      ref={frame}
      className="explanation-html"
      title="解説の図"
      src={frameUrl(html)}
      sandbox="allow-scripts"
      loading="lazy"
      style={{ height }}
    />
  );
}

// An explanation: Markdown through the one sanitized path (ADR-0004), with its ```html run
// blocks each in a sandboxed frame (ADR-0018). Prompts and descriptions stay on QuizMarkdown.
export function ExplanationMarkdown({ children }: { children: string }) {
  return splitExplanation(children).map((s, i) =>
    s.kind === "markdown" ? (
      <QuizMarkdown key={i}>{s.text}</QuizMarkdown>
    ) : (
      <HtmlFrame key={i} html={s.text} />
    ),
  );
}
