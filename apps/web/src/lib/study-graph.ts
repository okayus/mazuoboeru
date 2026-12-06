// 学習グラフ (CONTEXT.md Study Graph): the tags of the quizzes the caller answered, as a
// co-occurrence network. A node is a tag, grown by its Study Days; an edge joins two tags that
// sit on the same quiz, thicker the more Study Days the quizzes carrying both have. Ported from
// kokemusu's 石のつながり (docs/visualization.md §6 there): the fixed scales, the deterministic
// force layout and the reach rule are the same; the 量 is this app's Study Days.
//
// Not the public Tag Graph (#/tags, lib/tag-graph-layout.ts): that one is drawn from every
// published quiz and counts quizzes; this one is private, drawn from the caller's own answers,
// and counts days.

import { byText, pct, type StudyFacts } from "./study";

// ------------------------------------------------------------------ the fold

/** 今月 / 今年 / 全期間 — the three windows the graph offers. */
export type GraphPeriod = "month" | "year" | "all";

/** A tag on the map: its Study Days in the period, and the answers behind its accuracy. */
export type GraphNode = {
  id: string;
  name: string;
  amount: number;
  correct: number;
  total: number;
};

/** An edge: the two tags' ids (`a` < `b`, one per pair) and the Study Days they share. */
export type GraphEdge = { a: string; b: string; amount: number };

export type StudyGraph = { nodes: GraphNode[]; edges: GraphEdge[] };

/** First day of the running month / year by the server's today; null = 全期間 cuts nothing. */
export function periodStartDay(period: GraphPeriod, today: string): string | null {
  if (period === "month") return `${today.slice(0, 7)}-01`;
  if (period === "year") return `${today.slice(0, 4)}-01-01`;
  return null;
}

/**
 * Fold the tallies of the period into the map. A tag's amount is the number of distinct days
 * on which a quiz carrying it was answered (a day with three of its quizzes is one day); an
 * edge's is the same over the quizzes carrying both tags. A quiz with several tags feeds each
 * of them whole (ADR-0006: an answer counts toward every tag of its quiz). Nodes come amount
 * descending (ties by name, then id — the layout seeds in this order, so it must be stable),
 * edges amount descending (ties by pair).
 */
export function buildGraph(facts: StudyFacts, period: GraphPeriod): StudyGraph {
  const from = periodStartDay(period, facts.today);
  const tagsOf = new Map(
    facts.quizzes.map((q) => [q.id, [...new Set(q.tagIds)].sort(byText)] as const),
  );
  const nodes = new Map<string, { days: Set<string>; correct: number; total: number }>();
  const edges = new Map<string, { a: string; b: string; days: Set<string> }>();
  for (const t of facts.tallies) {
    if (from !== null && t.day < from) continue;
    const tagIds = tagsOf.get(t.quizId) ?? [];
    tagIds.forEach((id, i) => {
      const node = nodes.get(id) ?? { days: new Set<string>(), correct: 0, total: 0 };
      node.days.add(t.day);
      node.correct += t.correct;
      node.total += t.total;
      nodes.set(id, node);
      // The ids are sorted, so each pair arrives once per tally with a < b.
      for (const other of tagIds.slice(i + 1)) {
        const key = JSON.stringify([id, other]);
        const edge = edges.get(key) ?? { a: id, b: other, days: new Set<string>() };
        edge.days.add(t.day);
        edges.set(key, edge);
      }
    });
  }
  const names = new Map(facts.tags.map((t) => [t.id, t.name] as const));
  return {
    nodes: [...nodes]
      .map(([id, n]) => ({
        id,
        name: names.get(id) ?? "?",
        amount: n.days.size,
        correct: n.correct,
        total: n.total,
      }))
      .sort((x, y) => y.amount - x.amount || byText(x.name, y.name) || byText(x.id, y.id)),
    edges: [...edges.values()]
      .map((e) => ({ a: e.a, b: e.b, amount: e.days.size }))
      .sort((x, y) => y.amount - x.amount || byText(x.a, y.a) || byText(x.b, y.b)),
  };
}

// ---------------------------------------------------------------- pure layout

export const VIEW_W = 600;
export const VIEW_H = 460;

const round2 = (v: number) => Math.round(v * 100) / 100;

// Nodes grow on a FIXED scale, like the heatmap's level ladder: the same size means the same
// number of Study Days in every period and on every account, and each new day visibly feeds
// its tags. Area ~ days via sqrt, floored to stay findable, capped so one tag cannot swallow
// the map (the cap is reached at about 46 days).
const R_MIN = 7;
const R_GROW = 3.4;
const R_MAX = 30;

export const nodeRadius = (amount: number): number =>
  round2(Math.min(R_MAX, R_MIN + R_GROW * Math.sqrt(amount)));

/** Edges thicken on the same fixed terms: sqrt growth, capped. */
export const edgeWidth = (amount: number): number =>
  round2(Math.min(6, 1 + 0.9 * Math.sqrt(amount)));

export type LaidNode = { id: string; x: number; y: number; r: number };

type Body = LaidNode & { fx: number; fy: number };

/** Kept clear of the frame; the extra below a node is its label line. */
const PAD = 10;
const LABEL_PAD = 26;
const ITERATIONS = 300;
/** Fraction of its centre distance a node drifts inward per pass. */
const GRAVITY = 0.15;
/** Clearance joined nodes settle at — below it their spring lets go. */
const SPRING_REST = 12;
/** The golden angle, radians — phyllotaxis seeding, like seeds in a sunflower. */
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Deterministic force layout, Fruchterman–Reingold flavour: seed on a phyllotaxis spiral in
 * input order, then let three forces settle — repulsion between all nodes (measured surface
 * to surface, so a grown node claims its area), spring attraction along edges, and a pull to
 * the centre that keeps islands and lone nodes in frame. No randomness anywhere: the same
 * answers draw the same map every time, so it can be watched growing.
 */
export function layoutGraph(
  nodes: readonly Pick<GraphNode, "id" | "amount">[],
  edges: readonly Pick<GraphEdge, "a" | "b">[],
): LaidNode[] {
  if (nodes.length === 0) return [];
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;
  // Spiral seeding fills the disc evenly (a plain ring start survives the forces as a
  // ring-shaped hollow), and since input is amount-descending the grown nodes open near the
  // centre with the young ones on the rim.
  const seedSpread = Math.min(VIEW_W, VIEW_H) / 2 - 40;
  const bodies: Body[] = nodes.map((node, i) => {
    const angle = i * GOLDEN_ANGLE;
    const spread = seedSpread * Math.sqrt((i + 0.5) / nodes.length);
    return {
      id: node.id,
      x: cx + spread * Math.cos(angle),
      y: cy + spread * Math.sin(angle),
      r: nodeRadius(node.amount),
      fx: 0,
      fy: 0,
    };
  });
  const byId = new Map(bodies.map((b) => [b.id, b] as const));
  const springs: [Body, Body][] = [];
  for (const e of edges) {
    const a = byId.get(e.a);
    const b = byId.get(e.b);
    if (a !== undefined && b !== undefined) springs.push([a, b]);
  }
  // Ideal spacing shrinks as nodes multiply; capped, or a near-empty map would spread its
  // two nodes a whole frame apart.
  const k = Math.min(90, Math.sqrt((VIEW_W * VIEW_H) / bodies.length) * 0.55);
  for (let t = 0; t < ITERATIONS; t++) {
    // Linear cooling: bold early strides settle into millimetre nudges.
    const heat = 1 + 0.1 * Math.min(VIEW_W, VIEW_H) * (1 - t / ITERATIONS);
    for (const b of bodies) {
      b.fx = 0;
      b.fy = 0;
    }
    bodies.forEach((a, i) => {
      for (const b of bodies.slice(i + 1)) {
        let ux = a.x - b.x;
        let uy = a.y - b.y;
        let d = Math.hypot(ux, uy);
        if (d < 0.01) {
          // Coincident nodes (cannot arise from the spiral, but never divide by ~0): part
          // them along a fixed axis.
          ux = 1;
          uy = 0;
          d = 1;
        }
        const gap = Math.max(1, d - a.r - b.r);
        const push = (k * k) / gap / d;
        a.fx += ux * push;
        a.fy += uy * push;
        b.fx -= ux * push;
        b.fy -= uy * push;
      }
    });
    for (const [a, b] of springs) {
      const ux = b.x - a.x;
      const uy = b.y - a.y;
      const d = Math.max(0.01, Math.hypot(ux, uy));
      // FR attraction on the surface clearance (so several edges cannot squash their nodes
      // into each other), and uniform on purpose: the amount already speaks through the
      // edge's thickness.
      const slack = d - a.r - b.r - SPRING_REST;
      if (slack <= 0) continue;
      const pull = (slack * slack) / k / d;
      a.fx += ux * pull;
      a.fy += uy * pull;
      b.fx -= ux * pull;
      b.fy -= uy * pull;
    }
    for (const b of bodies) {
      b.fx += (cx - b.x) * GRAVITY;
      b.fy += (cy - b.y) * GRAVITY;
      const len = Math.hypot(b.fx, b.fy);
      if (len < 0.01) continue;
      const step = Math.min(len, heat);
      b.x = clamp(b.x + (b.fx / len) * step, PAD + b.r, VIEW_W - PAD - b.r);
      b.y = clamp(b.y + (b.fy / len) * step, PAD + b.r, VIEW_H - PAD - b.r - LABEL_PAD);
    }
  }
  // Centre the finished map: the forces can leave it leaning on one wall, and a lean is
  // layout debris, not data. The in-loop clamps guarantee the bounding box fits, so a zero
  // shift is always inside the clamp range.
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const b of bodies) {
    minX = Math.min(minX, b.x - b.r);
    maxX = Math.max(maxX, b.x + b.r);
    minY = Math.min(minY, b.y - b.r);
    maxY = Math.max(maxY, b.y + b.r + LABEL_PAD);
  }
  const shiftX = clamp((VIEW_W - minX - maxX) / 2, PAD - minX, VIEW_W - PAD - maxX);
  const shiftY = clamp((VIEW_H - minY - maxY) / 2, PAD - minY, VIEW_H - PAD - maxY);
  return bodies.map((b) => ({
    id: b.id,
    x: round2(b.x + shiftX),
    y: round2(b.y + shiftY),
    r: b.r,
  }));
}

// A node's name sits centred under it — unless it would cross the frame's side. A tag runs
// to 30 characters ("Cloudflare Workers" is 18), and a name spilling out of the SVG leaves
// the card on a phone. The width is an estimate — the label is
// 11px in the CSS (.tg-label), a narrow glyph about 0.62em and anything else a full em —
// erring wide and kept LABEL_SIDE_GAP clear of the side, so a label never crosses.
const LABEL_EM = 11;
const NARROW_EM = 0.62;
const LABEL_SIDE_GAP = 2;

/** A label's width in viewBox units, estimated from its glyphs. */
export function labelWidth(name: string): number {
  let width = 0;
  for (const ch of name) width += ch <= "\u007f" ? LABEL_EM * NARROW_EM : LABEL_EM;
  return width;
}

/** Centre of a node's label: the node's x, pulled inward when the name would cross a side. */
export function labelX(x: number, name: string): number {
  const half = labelWidth(name) / 2 + LABEL_SIDE_GAP;
  if (half * 2 >= VIEW_W) return VIEW_W / 2;
  return Math.min(VIEW_W - half, Math.max(half, x));
}

/**
 * Hover text and accessible name of a node: its Study Days, and the accuracy over the same
 * period.
 */
export const nodeTitle = (node: GraphNode): string =>
  `${node.name} · 学習 ${node.amount} 日 · 正答率 ${pct(node.correct, node.total)}`;

/** Hover text of an edge: the pair and the Study Days they share. */
export const edgeTitle = (a: GraphNode, b: GraphNode, amount: number): string =>
  `${a.name} × ${b.name} · 学習 ${amount} 日`;

// --------------------------------------------------------------- pure reach

/** The tags joined to `id` — the ones sharing a quiz with it on this map. */
export function bridgedTo(edges: readonly GraphEdge[], id: string): Set<string> {
  const near = new Set<string>();
  for (const e of edges) {
    if (e.a === id) near.add(e.b);
    else if (e.b === id) near.add(e.a);
  }
  return near;
}

/**
 * What the map keeps while tags are chosen: the chosen tags that are on this map, plus every
 * tag joined to ALL of them. The intersection, not the union — the quiz list narrows by AND
 * and the timeline lists the set × the tags co-occurring with it, so a second tag must
 * narrow the map, never widen it back. An edge is a pairwise fact, so this is the closest
 * the map gets to "co-occurs with the whole set" without walking the quizzes. No chosen tag
 * on the map (nothing chosen, or a period they have no answer in) keeps everything.
 */
export function reachOf(
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  chosen: ReadonlySet<string>,
): Set<string> {
  const onMap = nodes.filter((n) => chosen.has(n.id)).map((n) => n.id);
  if (onMap.length === 0) return new Set(nodes.map((n) => n.id));
  const reach = new Set(onMap);
  const nearEach = onMap.map((id) => bridgedTo(edges, id));
  for (const n of nodes) {
    if (nearEach.every((near) => near.has(n.id))) reach.add(n.id);
  }
  return reach;
}
