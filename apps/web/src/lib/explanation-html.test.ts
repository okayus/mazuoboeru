import { describe, expect, it } from "vitest";
import {
  FRAME_PATH,
  frameUrl,
  reportedHeight,
  splitExplanation,
  withoutHtml,
} from "./explanation-html";

const html = '<p id="a">100% #1</p>\n<script>\nconst s = "図";\n</script>';
const explanation = `正解は A。\n\n\`\`\`html run\n${html}\n\`\`\`\n\n続きの文。`;

describe("splitExplanation", () => {
  it("cuts the figure out from between the surrounding Markdown", () => {
    expect(splitExplanation(explanation)).toEqual([
      { kind: "markdown", text: "正解は A。" },
      { kind: "html", text: html },
      { kind: "markdown", text: "続きの文。" },
    ]);
  });

  it("leaves an ordinary html code block in the Markdown", () => {
    const text = "例:\n\n```html\n<p>例</p>\n```";
    expect(splitExplanation(text)).toEqual([{ kind: "markdown", text }]);
  });

  it("leaves an unclosed block in the Markdown", () => {
    const text = "```html run\n<p>例</p>";
    expect(splitExplanation(text)).toEqual([{ kind: "markdown", text }]);
  });
});

describe("withoutHtml", () => {
  it("keeps only the text", () => {
    expect(withoutHtml(explanation)).toBe("正解は A。\n\n続きの文。");
  });
});

describe("frameUrl", () => {
  it("carries the HTML in the fragment so that it reads back unchanged", () => {
    const url = new URL(frameUrl(html), "https://example.com");
    expect(url.pathname).toBe(FRAME_PATH);
    expect(url.search).toBe("");
    expect(decodeURIComponent(url.hash.slice(1))).toBe(html);
  });
});

describe("reportedHeight", () => {
  it("reads the height and keeps it within bounds", () => {
    expect(reportedHeight({ type: "explanation-frame", height: 700.2 })).toBe(701);
    expect(reportedHeight({ type: "explanation-frame", height: 1e9 })).toBe(2000);
  });

  it("ignores anything else", () => {
    expect(reportedHeight({ type: "other", height: 700 })).toBeNull();
    expect(reportedHeight({ type: "explanation-frame", height: "700" })).toBeNull();
    expect(reportedHeight(null)).toBeNull();
  });
});
