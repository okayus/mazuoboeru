import { useEffect, useRef, useState } from "react";
import { weekdayOf } from "../lib/day-key";
import {
  accuracyNote,
  cellName,
  cellTitle,
  type Heatmap,
  leanOf,
  walkTarget,
} from "../lib/study-heatmap";

// 学習ヒートマップ (CONTEXT.md Study Heatmap): the one heatmap — the day's answers, weeks as
// columns, weekdays as rows (Sunday first), five shades, and a hue for which side the day had
// more of: 正解 (teal), 不正解 (red-brown), the neutral green on a tie and on nothing. It never
// splits by tag: per-tag devotion is the graph's and the timeline's job. Hand-written SVG on a
// fixed grid; the wrapper scrolls horizontally and starts at the right edge, where today is.
// Every cell is a button: tapping it lands on the quiz list narrowed to that one day.
// Ported from kokemusu's 総草 (Heatmap.tsx there).

const CELL = 11;
const GAP = 2; // a 2px surface gap between fills
const STEP = CELL + GAP;
const GUTTER_X = 22; // room for 月/水/金
const GUTTER_Y = 14; // room for month labels
// A focused cell's ring (2px outline, 2px offset) reaches this far past the cell. The svg
// and the scroll wrapper clip whatever they don't contain, so the last column and the bottom
// row get that much room after their gap.
const RING = 4;
const WEEKDAY_ROWS = [
  { row: 1, text: "月" },
  { row: 3, text: "水" },
  { row: 5, text: "金" },
];

// Exported for the markup test — the grid math (columns, rows, labels) and the cells'
// button contract are locked there.
export function HeatmapChart(props: {
  label: string;
  data: Heatmap;
  onDayTap: (day: string) => void;
}) {
  const { label, data, onDayTap } = props;
  const offset = weekdayOf(data.from);
  const cells = data.days.map((d, i) => ({
    ...d,
    col: Math.floor((offset + i) / 7),
    row: (offset + i) % 7,
  }));
  const weeks = cells.length === 0 ? 0 : (cells[cells.length - 1]?.col ?? 0) + 1;
  const accuracy = accuracyNote(data);
  const width = GUTTER_X + weeks * STEP + RING;
  const height = GUTTER_Y + 7 * STEP + RING;

  // Each month is labelled at the column its 1st day falls in (a leading partial month goes
  // unlabelled rather than colliding with its neighbour).
  const months = cells.filter((c) => c.day.endsWith("-01"));

  // One tab stop for the whole grid — 53 weeks of cells would be that many stops before the
  // graph. The stop starts on today (the right edge, where the scroll starts) and follows
  // focus: the arrow keys walk the cells and whichever cell was focused last keeps the stop.
  // A stop the window moved out from under reverts to today.
  const [stopDay, setStopDay] = useState<string | null>(null);
  const tabDay = stopDay !== null && data.from <= stopDay && stopDay <= data.to ? stopDay : data.to;

  const svgRef = useRef<SVGSVGElement>(null);
  const focusCell = (index: number) => {
    const target = cells[index];
    if (target === undefined) return;
    // focus() also scrolls the wrapper to the cell, so walking left across the weeks brings
    // the older columns into view.
    svgRef.current?.querySelector<SVGRectElement>(`[data-day="${target.day}"]`)?.focus();
  };

  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Today lives at the right edge; start there. Keyed on the window, not the data, so a
    // revalidation doesn't yank the reader's scroll back.
    const el = scrollRef.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [data.from, data.to]);

  return (
    <figure className="heatmap">
      <figcaption className="heatmap-caption">
        <span>{label}</span>
        <span className="heatmap-totals">
          <span className="heatmap-total">計 {data.total} 回答</span>
          {accuracy !== null && <span className="heatmap-accuracy">{accuracy}</span>}
        </span>
      </figcaption>
      <div className="heatmap-scroll" ref={scrollRef}>
        {/* A group, not an image: an image's children are presentational, and these cells
            are buttons. */}
        <svg
          ref={svgRef}
          width={width}
          height={height}
          role="group"
          aria-label={`${label}: ${data.from} から ${data.to} のヒートマップ、計 ${data.total} 回答${
            accuracy === null ? "" : `、${accuracy}`
          }`}
        >
          {/* Axis labels are context for the eye; every cell names its own day. */}
          <g aria-hidden="true">
            {months.map((m) => (
              <text
                key={m.day}
                className="heatmap-axis"
                x={GUTTER_X + m.col * STEP}
                y={GUTTER_Y - 4}
              >
                {+m.day.slice(5, 7)}月
              </text>
            ))}
            {WEEKDAY_ROWS.map((w) => (
              <text
                key={w.text}
                className="heatmap-axis"
                x={GUTTER_X - 5}
                y={GUTTER_Y + w.row * STEP + CELL - 2}
                textAnchor="end"
              >
                {w.text}
              </text>
            ))}
          </g>
          {cells.map((c, i) => {
            const tap = () => onDayTap(c.day);
            const lean = leanOf(c.correct, c.count - c.correct);
            return (
              // No native button exists inside SVG, so this rebuilds one the way the graph's
              // nodes do: role + tabindex + the native keyboard contract — Enter on keydown,
              // Space on keyup, keydown only swallows the scroll — plus the walk (walkTarget)
              // that makes one tab stop enough.
              <rect
                key={c.day}
                className={`heatmap-cell l${c.level}${lean === null ? "" : ` ${lean}`}${
                  c.day === data.to ? " today" : ""
                }`}
                data-day={c.day}
                role="button"
                tabIndex={c.day === tabDay ? 0 : -1}
                aria-label={cellName(c)}
                x={GUTTER_X + c.col * STEP}
                y={GUTTER_Y + c.row * STEP}
                width={CELL}
                height={CELL}
                rx={2}
                onClick={tap}
                onFocus={() => setStopDay(c.day)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    tap();
                    return;
                  }
                  if (e.key === " ") {
                    e.preventDefault();
                    return;
                  }
                  const target = walkTarget(e.key, i, cells.length);
                  if (target !== null) {
                    e.preventDefault();
                    focusCell(target);
                  }
                }}
                onKeyUp={(e) => {
                  if (e.key === " ") tap();
                }}
              >
                <title>{cellTitle(c)}</title>
              </rect>
            );
          })}
        </svg>
      </div>
      <div className="heatmap-legend" aria-hidden="true">
        <span>少</span>
        {[0, 1, 2, 3, 4].map((level) => (
          <i key={level} className={`l${level}`} />
        ))}
        <span>多</span>
        {/* The two hues, one swatch each. */}
        <span className="heatmap-legend-kind">
          <i className="right" />
          正解が多い日
        </span>
        <span className="heatmap-legend-kind">
          <i className="wrong" />
          不正解が多い日
        </span>
      </div>
    </figure>
  );
}

/**
 * The heatmap in its card. A tapped cell hands its day to `onDayTap` (the quiz list's one-day
 * filter).
 */
export function StudyHeatmapSection(props: { data: Heatmap; onDayTap: (day: string) => void }) {
  return (
    <section className="card study-heatmap">
      <h3>毎日の回答</h3>
      <HeatmapChart label="直近 1 年" data={props.data} onDayTap={props.onDayTap} />
    </section>
  );
}
