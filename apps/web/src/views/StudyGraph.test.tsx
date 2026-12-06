import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  edgeWidth,
  type GraphEdge,
  type GraphNode,
  nodeRadius,
  type StudyGraph,
} from "../lib/study-graph";
import { StudyGraphChart } from "./StudyGraph";

// The chart is pure output of props, so the structure a browser would be eyeballed for is
// asserted on static markup; the layout itself is locked in lib/study-graph.test.ts.

/** A node whose answers are 5 per Study Day, 4 of them right — 正答率 80%. */
const node = (id: string, amount: number): GraphNode => ({
  id,
  name: id.toUpperCase(),
  amount,
  correct: amount * 4,
  total: amount * 5,
});
const edge = (a: string, b: string, amount = 1): GraphEdge => ({ a, b, amount });

const render = (graph: StudyGraph, selected: { id: string; name: string }[] = []) =>
  renderToStaticMarkup(
    <StudyGraphChart graph={graph} selected={selected} onTagTap={() => {}} onEdgeTap={() => {}} />,
  );

describe("StudyGraphChart markup", () => {
  const graph: StudyGraph = { nodes: [node("a", 5), node("b", 1)], edges: [edge("a", "b", 2)] };
  const html = render(graph);

  it("offers each tag as a keyboard-reachable button named with its Study Days and accuracy", () => {
    expect(html).toContain('aria-label="A · 学習 5 日 · 正答率 80%"');
    expect(html).toContain('aria-label="B · 学習 1 日 · 正答率 80%"');
    // 2 nodes + 1 edge: every tappable thing is a real tab stop.
    expect(html.match(/role="button"/g)).toHaveLength(3);
    expect(html.match(/tabindex="0"/g)).toHaveLength(3);
  });

  it("is a set of toggle buttons: nothing pressed until a tag is chosen", () => {
    // aria-pressed is what makes them toggles, and the CSS reads the same attribute — so it
    // is always present, true or false.
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(3);
    expect(html).not.toContain('aria-pressed="true"');
  });

  it("presses the chosen tags, and an edge only once both its ends are chosen", () => {
    const one = render(graph, [{ id: "a", name: "A" }]);
    expect(one).toMatch(/aria-pressed="true" aria-label="A · 学習 5 日 · 正答率 80%"/);
    expect(one).toMatch(/aria-pressed="false" aria-label="B · 学習 1 日 · 正答率 80%"/);
    expect(one).toMatch(/aria-pressed="false" aria-label="A × B · 学習 2 日"/);
    const both = render(graph, [
      { id: "b", name: "B" },
      { id: "a", name: "A" },
    ]);
    expect(both.match(/aria-pressed="true"/g)).toHaveLength(3);
  });

  it("hides nothing, and lights no spotlight, at rest", () => {
    expect(html).not.toContain("data-hidden");
    expect(html).not.toContain("data-far");
    expect(html).not.toContain("data-near");
    expect(render(graph, [{ id: "a", name: "A" }])).not.toContain("data-hidden");
  });

  it("hides the tags out of the chosen tag's reach, and the edges to them", () => {
    // a–b, b–c: choosing a keeps b (joined to it) and loses c with its edge.
    const chain: StudyGraph = {
      nodes: [node("a", 3), node("b", 2), node("c", 1)],
      edges: [edge("a", "b"), edge("b", "c")],
    };
    const html2 = render(chain, [{ id: "a", name: "A" }]);
    expect(html2).toMatch(/aria-label="C · 学習 1 日 · 正答率 80%" data-hidden="true"/);
    expect(html2).toMatch(/aria-label="B × C · 学習 1 日" data-hidden="true"/);
    expect(html2).not.toMatch(/aria-label="A · 学習 3 日 · 正答率 80%" data-hidden/);
    expect(html2).not.toMatch(/aria-label="B · 学習 2 日 · 正答率 80%" data-hidden/);
    expect(html2).not.toMatch(/aria-label="A × B · 学習 1 日" data-hidden/);
    // Hidden by attribute only — the node keeps its place for its return.
    expect(html2.match(/role="button"/g)).toHaveLength(5);
  });

  it("sizes nodes by their Study Days and edges by the days they share", () => {
    expect(html).toContain(`r="${nodeRadius(5)}"`);
    expect(html).toContain(`r="${nodeRadius(1)}"`);
    expect(html).toContain(`stroke-width="${edgeWidth(2)}"`);
  });

  it("offers the edge as a button named with the pair, with a fat hit stroke", () => {
    // A hairline edge stays tappable through the transparent 14px hit line.
    expect(html).toContain('aria-label="A × B · 学習 2 日"');
    expect(html).toContain("<title>A × B · 学習 2 日</title>");
    expect(html).toContain('class="tg-hit-line"');
    expect(html).not.toContain('aria-hidden="true"');
  });

  it("writes each tag's name under it", () => {
    expect(html).toContain(">A</text>");
    expect(html).toContain(">B</text>");
  });
});
