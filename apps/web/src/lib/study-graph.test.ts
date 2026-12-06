import { describe, expect, it } from "vitest";
import type { StudyFacts } from "./study";
import {
  bridgedTo,
  buildGraph,
  edgeTitle,
  edgeWidth,
  type GraphEdge,
  type GraphNode,
  labelWidth,
  labelX,
  type LaidNode,
  layoutGraph,
  nodeRadius,
  nodeTitle,
  periodStartDay,
  reachOf,
  VIEW_H,
  VIEW_W,
} from "./study-graph";

const node = (id: string, amount: number): GraphNode => ({
  id,
  name: id.toUpperCase(),
  amount,
  correct: amount,
  total: amount,
});
const edge = (a: string, b: string, amount = 1): GraphEdge => ({ a, b, amount });

const at = (laid: LaidNode[], id: string): LaidNode => {
  const hit = laid.find((p) => p.id === id);
  if (hit === undefined) throw new Error(`node ${id} was not laid out`);
  return hit;
};

describe("periodStartDay", () => {
  it("opens 今月 / 今年 on the 1st by the server's today, and cuts nothing for 全期間", () => {
    expect(periodStartDay("month", "2026-09-10")).toBe("2026-09-01");
    expect(periodStartDay("year", "2026-09-10")).toBe("2026-01-01");
    expect(periodStartDay("all", "2026-09-10")).toBeNull();
  });
});

describe("buildGraph — tags sized by Study Days, joined by the quizzes they share", () => {
  const tally = (day: string, quizId: string, correct: number, total: number) => ({
    day,
    quizId,
    correct,
    total,
  });
  const facts: StudyFacts = {
    today: "2026-09-10",
    tags: [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
      { id: "c", name: "C" },
    ],
    quizzes: [
      { id: "q1", title: "q1", tagIds: ["a", "b"] },
      { id: "q2", title: "q2", tagIds: ["a"] },
      { id: "q3", title: "q3", tagIds: ["c"] },
      // The same pair, spelled the other way round on another quiz.
      { id: "q4", title: "q4", tagIds: ["b", "a"] },
      { id: "q5", title: "q5", tagIds: [] },
    ],
    tallies: [
      tally("2025-12-31", "q1", 1, 1),
      tally("2026-08-10", "q3", 1, 1),
      tally("2026-09-01", "q1", 2, 3),
      // Same day as q1: tag a was studied on ONE day, whatever the number of quizzes.
      tally("2026-09-01", "q2", 1, 1),
      tally("2026-09-02", "q5", 1, 1),
      tally("2026-09-05", "q4", 0, 2),
    ],
  };

  it("counts distinct days per tag and per pair over every period — an untagged quiz feeds none", () => {
    expect(buildGraph(facts, "all")).toEqual({
      nodes: [
        { id: "a", name: "A", amount: 3, correct: 4, total: 7 },
        { id: "b", name: "B", amount: 3, correct: 3, total: 6 },
        { id: "c", name: "C", amount: 1, correct: 1, total: 1 },
      ],
      edges: [{ a: "a", b: "b", amount: 3 }],
    });
  });

  it("weighs 今月 with this month's days only, and drops a tag with none", () => {
    expect(buildGraph(facts, "month")).toEqual({
      nodes: [
        { id: "a", name: "A", amount: 2, correct: 3, total: 6 },
        { id: "b", name: "B", amount: 2, correct: 2, total: 5 },
      ],
      edges: [{ a: "a", b: "b", amount: 2 }],
    });
  });

  it("weighs 今年 from January 1st", () => {
    const graph = buildGraph(facts, "year");
    expect(graph.nodes.map((n) => [n.id, n.amount])).toEqual([
      ["a", 2],
      ["b", 2],
      ["c", 1],
    ]);
  });

  it("orders nodes by amount, then name — whatever order the facts arrive in", () => {
    const shuffled: StudyFacts = {
      ...facts,
      tags: [...facts.tags].reverse(),
      quizzes: [...facts.quizzes].reverse(),
      tallies: [...facts.tallies].reverse(),
    };
    expect(buildGraph(shuffled, "all")).toEqual(buildGraph(facts, "all"));
  });

  it("is empty without an answer on a tagged quiz", () => {
    expect(buildGraph({ ...facts, tallies: [] }, "all")).toEqual({ nodes: [], edges: [] });
  });
});

describe("nodeRadius — nodes grow on a fixed scale, like the heatmap's levels", () => {
  it("grows monotonically with Study Days and saturates", () => {
    expect(nodeRadius(1)).toBeLessThan(nodeRadius(4));
    expect(nodeRadius(4)).toBeLessThan(nodeRadius(25));
    expect(nodeRadius(1000)).toBe(nodeRadius(10_000));
  });

  it("keeps a one-day tag visible", () => {
    expect(nodeRadius(1)).toBeGreaterThanOrEqual(7);
  });
});

describe("edgeWidth", () => {
  it("thickens monotonically with shared Study Days and saturates", () => {
    expect(edgeWidth(1)).toBeLessThan(edgeWidth(4));
    expect(edgeWidth(4)).toBeLessThan(edgeWidth(16));
    expect(edgeWidth(100)).toBe(edgeWidth(1000));
  });
});

describe("layoutGraph", () => {
  it("is deterministic — the same answers draw the same map", () => {
    const nodes = [node("a", 9), node("b", 4), node("c", 1), node("d", 2)];
    const edges = [edge("a", "b", 3), edge("a", "c")];
    expect(layoutGraph(nodes, edges)).toEqual(layoutGraph(nodes, edges));
  });

  it("keeps every node, plus its label line, inside the frame", () => {
    const nodes = Array.from({ length: 30 }, (_, i) =>
      node(`t${String(i).padStart(2, "0")}`, (i % 7) + 1),
    );
    const edges = nodes.slice(1, 12).map((n, i) => edge("t00", n.id, i + 1));
    const laid = layoutGraph(nodes, edges);
    expect(laid).toHaveLength(30);
    for (const p of laid) {
      expect(p.x - p.r).toBeGreaterThanOrEqual(0);
      expect(p.x + p.r).toBeLessThanOrEqual(VIEW_W);
      expect(p.y - p.r).toBeGreaterThanOrEqual(0);
      // Room below every node for its name.
      expect(p.y + p.r).toBeLessThanOrEqual(VIEW_H - 20);
    }
  });

  it("pulls joined nodes together: the one joined pair ends closest", () => {
    const nodes = [node("a", 3), node("b", 3), node("c", 3), node("d", 3)];
    const laid = layoutGraph(nodes, [edge("a", "b", 2)]);
    const dist = (i: string, j: string) =>
      Math.hypot(at(laid, i).x - at(laid, j).x, at(laid, i).y - at(laid, j).y);
    const joined = dist("a", "b");
    for (const [i, j] of [
      ["a", "c"],
      ["a", "d"],
      ["b", "c"],
      ["b", "d"],
      ["c", "d"],
    ] as const) {
      expect(joined).toBeLessThan(dist(i, j));
    }
  });

  it("lets a lone node come to rest near the centre, not pinned to a wall", () => {
    const laid = layoutGraph([node("a", 1)], []);
    const p = at(laid, "a");
    expect(Math.abs(p.x - VIEW_W / 2)).toBeLessThan(40);
    expect(Math.abs(p.y - VIEW_H / 2)).toBeLessThan(40);
  });

  it("is nothing for an empty map", () => {
    expect(layoutGraph([], [])).toEqual([]);
  });
});

describe("labelX — a node's name stays inside the frame", () => {
  it("estimates a narrow glyph at 0.62em and anything else at a full em of the 11px label", () => {
    expect(labelWidth("Go")).toBeCloseTo(13.64);
    expect(labelWidth("並行処理")).toBe(44);
    // D, 1 and the space are narrow; の, 制 and 限 are not.
    expect(labelWidth("D1 の制限")).toBeCloseTo(6.82 * 3 + 11 * 3);
  });

  it("centres a name under its node while it fits", () => {
    expect(labelX(300, "Cloudflare Workers")).toBe(300);
    expect(labelX(12, "Go")).toBe(12);
  });

  it("pulls a long name inward at either side, just far enough to fit with 2 units to spare", () => {
    const half = labelWidth("Cloudflare Workers") / 2;
    expect(labelX(10, "Cloudflare Workers")).toBe(half + 2);
    expect(labelX(VIEW_W - 10, "Cloudflare Workers")).toBe(VIEW_W - half - 2);
  });

  it("centres a name wider than the frame on the frame", () => {
    expect(labelX(10, "長".repeat(60))).toBe(VIEW_W / 2);
  });
});

describe("nodeTitle / edgeTitle", () => {
  it("names a tag with its Study Days and its accuracy, a pair with the days they share", () => {
    const go: GraphNode = { id: "go", name: "Go", amount: 12, correct: 36, total: 50 };
    const web: GraphNode = { id: "web", name: "Web", amount: 3, correct: 1, total: 4 };
    expect(nodeTitle(go)).toBe("Go · 学習 12 日 · 正答率 72%");
    expect(edgeTitle(go, web, 2)).toBe("Go × Web · 学習 2 日");
  });
});

describe("bridgedTo", () => {
  const edges = [edge("a", "b"), edge("a", "c"), edge("c", "d")];

  it("names the tags at the other end of each of a tag's edges, whichever end it is", () => {
    expect(bridgedTo(edges, "a")).toEqual(new Set(["b", "c"]));
    expect(bridgedTo(edges, "c")).toEqual(new Set(["a", "d"]));
  });

  it("is empty for a lone tag", () => {
    expect(bridgedTo(edges, "e")).toEqual(new Set());
  });
});

describe("reachOf — what the map keeps while tags are chosen", () => {
  const nodes = [node("a", 5), node("b", 3), node("c", 2), node("d", 1)];
  // a–b, a–c, b–c form a triangle; d hangs off c alone.
  const edges = [edge("a", "b"), edge("a", "c"), edge("b", "c"), edge("c", "d")];

  it("keeps everything while nothing is chosen", () => {
    expect(reachOf(nodes, edges, new Set())).toEqual(new Set(["a", "b", "c", "d"]));
  });

  it("keeps a chosen tag and the tags joined to it, and hides the rest", () => {
    expect(reachOf(nodes, edges, new Set(["a"]))).toEqual(new Set(["a", "b", "c"]));
    expect(reachOf(nodes, edges, new Set(["d"]))).toEqual(new Set(["c", "d"]));
  });

  it("narrows with a second tag: only the tags joined to ALL chosen tags stay", () => {
    // b is joined to both a and c; d only to c — the AND filter's shape.
    expect(reachOf(nodes, edges, new Set(["a", "c"]))).toEqual(new Set(["a", "b", "c"]));
    // a and d share no edge themselves — both stay, being chosen — and c is the one tag
    // joined to both; b (not joined to d) goes.
    expect(reachOf(nodes, edges, new Set(["a", "d"]))).toEqual(new Set(["a", "c", "d"]));
  });

  it("keeps everything when the chosen tags have no answer in this period", () => {
    // The 選んだタグ outlive a period switch; a map they are not on has nothing to hide
    // relative to.
    expect(reachOf(nodes, edges, new Set(["zz"]))).toEqual(new Set(["a", "b", "c", "d"]));
  });
});
