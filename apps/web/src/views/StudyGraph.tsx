import { useCallback, useMemo, useState } from "react";
import type { StudyFacts, StudyTag } from "../lib/study";
import {
  bridgedTo,
  buildGraph,
  edgeTitle,
  edgeWidth,
  type GraphNode,
  type GraphPeriod,
  labelX,
  type LaidNode,
  layoutGraph,
  nodeTitle,
  reachOf,
  type StudyGraph,
  VIEW_H,
  VIEW_W,
} from "../lib/study-graph";

// 学習グラフ (CONTEXT.md Study Graph): the co-occurrence network of the tags the caller has
// answered. Hand-written SVG over the deterministic layout in lib/study-graph.ts. The map is
// the 操作盤 of the two views under it: a node tap toggles its tag in or out of the 選んだタグ, an
// edge tap toggles both its ends at once, and the set is read by the timeline (its axis) and
// the quiz list (AND filter) — the Dashboard view wires it up. While tags are chosen the map
// keeps only their reach (reachOf), and the node under the pointer or the keyboard focus is a
// spotlight: its edges come forward, what is not joined to it steps back.
// Ported from kokemusu's 石のつながり (TagGraph.tsx there).

// Exported for the markup test — geometry and structure are locked there.
export function StudyGraphChart(props: {
  graph: StudyGraph;
  /** The 選んだタグ: these nodes are pressed, and so is an edge whose both ends are. */
  selected: readonly StudyTag[];
  onTagTap: (tag: StudyTag) => void;
  onEdgeTap: (a: StudyTag, b: StudyTag) => void;
}) {
  const { nodes, edges } = props.graph;
  const laid = useMemo(() => layoutGraph(nodes, edges), [nodes, edges]);
  const at = new Map(laid.map((p) => [p.id, p] as const));
  const named = new Map(nodes.map((node) => [node.id, node] as const));
  const chosen = new Set(props.selected.map((t) => t.id));
  // The layout is over the whole period and only the drawing hides: a node keeps its place
  // while it is away, so the map never reshuffles on a tap.
  const reach = reachOf(nodes, edges, chosen);
  // The spotlight: the node under the pointer or the keyboard focus. Honoured only while it
  // is on the map and in reach — a period switch or a hide can take the node away without
  // any pointerleave.
  const [interest, setInterest] = useState<string | null>(null);
  const spot = interest !== null && reach.has(interest) ? interest : null;
  const nearSpot = spot === null ? null : bridgedTo(edges, spot);
  const endInterest = useCallback(
    (id: string) => setInterest((current) => (current === id ? null : current)),
    [],
  );
  return (
    <svg className="tg-chart" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
      {/* Edges first so nodes paint over them (and take the later tab stops). */}
      {edges.map((e) => {
        const pa = at.get(e.a);
        const pb = at.get(e.b);
        const na = named.get(e.a);
        const nb = named.get(e.b);
        if (pa === undefined || pb === undefined || na === undefined || nb === undefined) {
          return null;
        }
        // An edge goes with either end: hidden when one is, and under the spotlight only
        // when it touches the spot.
        const hidden = !reach.has(e.a) || !reach.has(e.b);
        return (
          <EdgeMark
            key={`${e.a}+${e.b}`}
            a={na}
            b={nb}
            pa={pa}
            pb={pb}
            amount={e.amount}
            pressed={chosen.has(e.a) && chosen.has(e.b)}
            hidden={hidden}
            spot={spot === null || hidden ? null : e.a === spot || e.b === spot ? "near" : "far"}
            onEdgeTap={props.onEdgeTap}
          />
        );
      })}
      {nodes.map((node) => {
        const p = at.get(node.id);
        if (p === undefined) return null;
        const hidden = !reach.has(node.id);
        return (
          <NodeMark
            key={node.id}
            node={node}
            at={p}
            pressed={chosen.has(node.id)}
            hidden={hidden}
            far={nearSpot !== null && !hidden && node.id !== spot && !nearSpot.has(node.id)}
            onTagTap={props.onTagTap}
            onInterest={setInterest}
            onInterestEnd={endInterest}
          />
        );
      })}
    </svg>
  );
}

function EdgeMark(props: {
  a: GraphNode;
  b: GraphNode;
  pa: LaidNode;
  pb: LaidNode;
  amount: number;
  pressed: boolean;
  /** An end of it is out of the 選んだタグ's reach: gone with it. */
  hidden: boolean;
  /** Under a spotlight: touching the spot (comes forward) or not (steps back). */
  spot: "near" | "far" | null;
  onEdgeTap: (a: StudyTag, b: StudyTag) => void;
}) {
  const { a, b, pa, pb } = props;
  const tap = () => props.onEdgeTap({ id: a.id, name: a.name }, { id: b.id, name: b.name });
  return (
    // The same rebuilt-button contract as NodeMark (no native button inside SVG). An edge is a
    // toggle for its two tags at once: aria-pressed says whether both ends are among the
    // 選んだタグ. The data attributes are the CSS's: HTML's `hidden` has no effect on SVG
    // elements.
    <g
      className="tg-bridge"
      role="button"
      tabIndex={0}
      aria-pressed={props.pressed}
      aria-label={edgeTitle(a, b, props.amount)}
      data-hidden={props.hidden || undefined}
      data-near={props.spot === "near" || undefined}
      data-far={props.spot === "far" || undefined}
      onClick={tap}
      onKeyDown={(e) => {
        if (e.key === "Enter") tap();
        if (e.key === " ") e.preventDefault();
      }}
      onKeyUp={(e) => {
        if (e.key === " ") tap();
      }}
    >
      <title>{edgeTitle(a, b, props.amount)}</title>
      {/* An invisible fat stroke keeps a hairline edge tappable. */}
      <line className="tg-hit-line" x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} strokeWidth={14} />
      <line
        className="tg-edge"
        x1={pa.x}
        y1={pa.y}
        x2={pb.x}
        y2={pb.y}
        strokeWidth={edgeWidth(props.amount)}
      />
    </g>
  );
}

function NodeMark(props: {
  node: GraphNode;
  at: LaidNode;
  pressed: boolean;
  /** Out of the 選んだタグ's reach: not joined to every chosen tag. */
  hidden: boolean;
  /** Outside the spotlight: neither the spot nor joined to it. */
  far: boolean;
  onTagTap: (tag: StudyTag) => void;
  /** The pointer or the keyboard focus arrived: this node is the spotlight. */
  onInterest: (id: string) => void;
  /** … and left. Only this node's own spotlight goes out with it. */
  onInterestEnd: (id: string) => void;
}) {
  const { node, at } = props;
  const tap = () => props.onTagTap({ id: node.id, name: node.name });
  return (
    // No native button exists inside SVG, so this rebuilds one: role + tabindex + the native
    // keyboard contract — Enter on keydown, Space on keyup, keydown only swallows the scroll.
    // A node is a toggle button — a tap chooses its tag, the same tap lets it go — and
    // aria-pressed carries that; the CSS reads the same attribute for the ring and the fade.
    // Hidden and far are data attributes (HTML's `hidden` has no effect on SVG elements): the
    // CSS hides with `visibility`, which takes the tab stop and the hit area away too.
    <g
      className="tg-node"
      role="button"
      tabIndex={0}
      aria-pressed={props.pressed}
      aria-label={nodeTitle(node)}
      data-hidden={props.hidden || undefined}
      data-far={props.far || undefined}
      onClick={tap}
      onKeyDown={(e) => {
        if (e.key === "Enter") tap();
        if (e.key === " ") e.preventDefault();
      }}
      onKeyUp={(e) => {
        if (e.key === " ") tap();
      }}
      // A finger's "hover" is the tap itself, so touch lights no spotlight (the tap chooses
      // instead); a mouse or a pen does. The keyboard's hover is focus — the visible kind
      // only, so a click's silent focus (no ring) leaves nothing behind once the pointer
      // moves on.
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") props.onInterest(node.id);
      }}
      onPointerLeave={() => props.onInterestEnd(node.id)}
      onFocus={(e) => {
        if (e.currentTarget.matches(":focus-visible")) props.onInterest(node.id);
      }}
      onBlur={() => props.onInterestEnd(node.id)}
    >
      <title>{nodeTitle(node)}</title>
      {/* An invisible disc keeps young nodes (r → R_MIN) tappable. */}
      <circle className="tg-hit" cx={at.x} cy={at.y} r={Math.max(at.r, 16)} />
      <circle className="tg-stone" cx={at.x} cy={at.y} r={at.r} />
      {/* Centred under the node, pulled inward where a long name would leave the frame. */}
      <text
        className="tg-label"
        x={labelX(at.x, node.name)}
        y={at.y + at.r + 14}
        textAnchor="middle"
      >
        {node.name}
      </text>
    </g>
  );
}

const PERIODS: { value: GraphPeriod; label: string }[] = [
  { value: "month", label: "今月" },
  { value: "year", label: "今年" },
  { value: "all", label: "全期間" },
];

/**
 * The period switch around the chart. The map stays on screen while the timeline and the
 * quiz list take turns below it, and its taps toggle the 選んだタグ that both of them read —
 * so the section holds no selection of its own, only the period.
 */
export function StudyGraphSection(props: {
  facts: StudyFacts;
  /** The 選んだタグ, drawn pressed. */
  selected: readonly StudyTag[];
  /** A node tap: in or out of the 選んだタグ (lib/study.ts toggleTag). */
  onTagTap: (tag: StudyTag) => void;
  /** An edge tap: both ends in or out at once (lib/study.ts togglePair). */
  onEdgeTap: (a: StudyTag, b: StudyTag) => void;
}) {
  const [period, setPeriod] = useState<GraphPeriod>("all");
  const { facts } = props;
  const graph = useMemo(() => buildGraph(facts, period), [facts, period]);

  // Until a tagged quiz is answered there is no map — appear when grown. Once the reader is
  // switching periods, though, an empty period is an answer: only an empty 全期間 hides it.
  if (period === "all" && graph.nodes.length === 0) return null;

  return (
    <section className="card study-graph">
      <div className="tg-head">
        <h3>タグのつながり</h3>
        <fieldset className="tg-period">
          <legend className="visually-hidden">期間</legend>
          {PERIODS.map((p) => (
            <label key={p.value}>
              <input
                type="radio"
                name="tg-period"
                value={p.value}
                checked={period === p.value}
                onChange={() => setPeriod(p.value)}
              />
              {p.label}
            </label>
          ))}
        </fieldset>
      </div>
      {graph.nodes.length === 0 ? (
        <p className="meta">この期間に回答した、タグ付きのクイズはありません。</p>
      ) : (
        <StudyGraphChart
          graph={graph}
          selected={props.selected}
          onTagTap={props.onTagTap}
          onEdgeTap={props.onEdgeTap}
        />
      )}
    </section>
  );
}
