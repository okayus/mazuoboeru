import {
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { byText, pct, type StudyFacts, type StudyTag } from "../lib/study";
import {
  type AdhocEntry,
  andRow,
  assembleRows,
  type AxisTick,
  axisTicks,
  BAR_CY,
  barGeom,
  barThickness,
  chartDomain,
  type ChartRow,
  type Domain,
  eraLabel,
  monthSegments,
  monthTitle,
  rowKey,
  rowNote,
  segmentAt,
  type Span,
  spanTitle,
  thicknessLevel,
  timelineRows,
  TODAY_LABEL,
  toSpan,
} from "../lib/study-timeline";

// 年表 (CONTEXT.md Study Timeline): one horizontal bar per tag set — first Study Day to last —
// sorted by start day so it reads as a 年表. Tapping a tag focuses it (the set itself + set ×
// each co-occurring tag, the 内訳); adding a chip to a focused row drills into 3+ tag AND
// rows, ad-hoc and never saved. Hand-written SVG; lib/study-timeline.ts owns the fold and the
// layout, this file only draws. Bars are position-encoded and all wear the one green —
// identity lives in the row's chips, not in color. The hue's steps and the bar's height carry
// 濃さ ＝ the share of days studied per 活動月 and 太さ ＝ Study Days; the numbers themselves
// wait in a popover that hover or a tap on the bar opens, and the accuracy the row is read
// for stands beside the bar. Ported from kokemusu's 石の年表 (TagTimeline.tsx there).

/** Focus-mode extras: the deep-dive picker and ad-hoc row controls. */
type DeepDive = {
  options: readonly StudyTag[];
  openFor: string | null;
  error: string | null;
  onToggle: (key: string | null) => void;
  onPick: (row: ChartRow, raw: string) => void;
  onRemove: (key: string) => void;
};

// Exported for the markup test — geometry and structure are locked there.
export function TimelineChart(props: {
  rows: ChartRow[];
  today: string;
  onTagTap: (tag: StudyTag) => void;
  deepDive?: DeepDive | undefined;
}) {
  const domain = chartDomain(props.rows, props.today);
  const [axisRef, axisPx] = useAxisPx();
  // One set of ticks: the axis's labels and every row's gridlines.
  const ticks = axisTicks(domain, axisPx);
  return (
    <div className="tl-grid">
      <TimelineAxis ticks={ticks} ref={axisRef} />
      {/* The third column's name. Decorative, like the axis: each bar's label says its accuracy. */}
      <span className="tl-acc-head" aria-hidden="true">
        正答率
      </span>
      {/* role="list": list-style is stripped for the grid, Safari drops list semantics without it. */}
      <ol className="tl-rows" role="list">
        {props.rows.map((row) => (
          <TimelineRowItem
            key={row.key}
            row={row}
            domain={domain}
            ticks={ticks}
            onTagTap={props.onTagTap}
            deepDive={props.deepDive}
          />
        ))}
      </ol>
      {props.deepDive && (
        <datalist id="tl-tag-options">
          {props.deepDive.options.map((t) => (
            <option key={t.id} value={t.name} />
          ))}
        </datalist>
      )}
      {/* What the bars wear: the height is the Study Days, the shade the share of a month's
          days studied (four steps, --moss-1 … 4; a dormant month --moss-0). Decorative —
          every number is in the bar's label and its tip. */}
      <div className="tl-legend" aria-hidden="true">
        <span className="tl-legend-item">太さ ＝ 学習日数</span>
        <span className="tl-legend-item">
          濃さ ＝ 学習した日の割合
          {[1, 2, 3, 4].map((level) => (
            <i key={level} className={`l${level}`} />
          ))}
        </span>
      </div>
    </div>
  );
}

/**
 * Before the first measurement — and in static markup, where no layout runs — the axis is
 * laid out for this width, a typical desktop bar column.
 */
const AXIS_NOMINAL_PX = 320;

/**
 * The axis column's width, measured rather than styled: how many labels fit is a function of
 * the column's pixel width, which only the browser knows (subgrid column, chip widths,
 * viewport), and no container query can count labels. useLayoutEffect so the first paint
 * already wears the measured set; a ResizeObserver for every later change (viewport, a picker
 * form widening the chip column, the section coming back from `hidden`). The chart measures,
 * since the rows' gridlines read the same ticks as the axis.
 */
function useAxisPx(): [Ref<SVGSVGElement>, number] {
  const ref = useRef<SVGSVGElement>(null);
  const [axisPx, setAxisPx] = useState(AXIS_NOMINAL_PX);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el === null) return;
    const measure = () => setAxisPx(el.getBoundingClientRect().width);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, axisPx];
}

/**
 * Decorative: every tick fact is recoverable from the rows' own words. Its width is the chart's
 * measure.
 */
function TimelineAxis(props: { ticks: readonly AxisTick[]; ref: Ref<SVGSVGElement> }) {
  return (
    <svg ref={props.ref} className="tl-axis" aria-hidden="true">
      {props.ticks.map((t) => (
        <text key={t.x} x={`${t.x}%`} y="10">
          {t.label}
        </text>
      ))}
      <text x="100%" y="10" textAnchor="end">
        {TODAY_LABEL}
      </text>
    </svg>
  );
}

function TimelineRowItem(props: {
  row: ChartRow;
  domain: Domain;
  ticks: readonly AxisTick[];
  onTagTap: (tag: StudyTag) => void;
  deepDive?: DeepDive | undefined;
}) {
  const { row, domain, ticks, deepDive } = props;
  const label = row.tags.map((t) => t.name).join(" × ");
  const pickerOpen = deepDive !== undefined && deepDive.openFor === row.key;
  return (
    <li className={row.adhoc ? "tl-row adhoc" : "tl-row"}>
      {/* The tag column's cell: the chips' line, then the 時代 in words under it — a grid, so
          the column is as wide as the wider of the two, not their sum. */}
      <div className="tl-rowhead">
        <span className="tl-tags">
          {row.tags.map((t) => (
            <button
              key={t.id}
              type="button"
              className="tag tl-chip"
              onClick={() => props.onTagTap(t)}
            >
              {t.name}
            </button>
          ))}
          {deepDive && !pickerOpen && (
            <button
              type="button"
              className="tl-add"
              aria-label={`${label} にタグを足して深掘り`}
              onClick={() => deepDive.onToggle(row.key)}
            >
              ＋
            </button>
          )}
          {deepDive && row.adhoc && (
            <button
              type="button"
              className="tl-remove"
              aria-label={`${label} の行を消す`}
              onClick={() => deepDive.onRemove(row.key)}
            >
              ×
            </button>
          )}
          {pickerOpen && (
            <form
              className="tl-picker"
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData(e.currentTarget);
                deepDive.onPick(row, String(fd.get("chip") ?? ""));
              }}
            >
              <input
                type="text"
                name="chip"
                list="tl-tag-options"
                autoComplete="off"
                maxLength={100}
                placeholder="タグの名前"
                aria-label={`${label} に足すタグ`}
                // The form appears on explicit request (＋), so focus follows the intent.
                autoFocus
              />
              <button type="submit">足す</button>
              <button
                type="button"
                aria-label="足すのをやめる"
                onClick={() => deepDive.onToggle(null)}
              >
                ×
              </button>
            </form>
          )}
          {pickerOpen && deepDive.error !== null && (
            <span role="alert" className="tl-pick-error">
              {deepDive.error}
            </span>
          )}
        </span>
        {/* The 時代 in words under the chips: the row reads 「名前 ＋ 期間」 like a résumé, and
            the bar column stays a drawing. */}
        {row.span !== null && <span className="tl-era">{eraLabel(row.span)}</span>}
      </div>
      {row.span === null ? (
        <span className="tl-empty meta">重なる回答なし</span>
      ) : (
        <>
          <TimelineBar span={row.span} domain={domain} ticks={ticks} />
          <span className="tl-acc" aria-hidden="true">
            {pct(row.span.correct, row.span.count)}
          </span>
        </>
      )}
    </li>
  );
}

// Interest invokers (hover or focus opens the tip, a long press on touch) are Chrome's for
// now. Where the attribute is unknown, a mouse and the keyboard get the same from a few
// handlers, and touch keeps popovertarget's native tap toggle either way.
const HAS_INTEREST =
  typeof HTMLButtonElement !== "undefined" && "interestForElement" in HTMLButtonElement.prototype;

/**
 * One bar: the era drawn in SVG, a transparent button laid over it as the hit target (the
 * anchor of the tip and the 28px thumb target a 1-day dot lacks), and the tip — a popover
 * with the numbers the bar encodes, opened by hover (interest) or a tap (popovertarget),
 * dismissed by Escape or a tap outside.
 */
function TimelineBar(props: { span: Span; domain: Domain; ticks: readonly AxisTick[] }) {
  const { span, domain, ticks } = props;
  const { x, w } = barGeom(span, domain);
  const h = barThickness(span.amount);
  const y = BAR_CY - h / 2;
  const segments = monthSegments(span, domain);
  // <clipPath> and popover ids are document-wide; one bar per row, so one id each.
  const id = useId();
  const clipId = `${id}c`;
  const tipId = `${id}t`;
  // The tip anchors to its own button by a name of the row's own: a name all rows shared
  // would resolve, for a popover in the top layer, to the LAST such element in the document
  // — everything in flow is laid out before the top layer, so "the last acceptable anchor"
  // is the last row's.
  const anchor = `--tl-${id.replace(/[^\w-]/g, "-")}`;
  const tipRef = useRef<HTMLDivElement>(null);
  // Whether the tip is open, kept from beforetoggle (synchronous, unlike toggle) so the
  // fallback never calls showPopover on an open one.
  const openRef = useRef(false);
  // The 活動月 under the last pointer, as its key: a pointer moving within one segment sets
  // the same string and re-renders nothing.
  const [monthAt, setMonthAt] = useState<string | null>(null);
  const locate = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    // The button covers the era, so the pointer's fraction of it is the era's — back onto the axis.
    setMonthAt(segmentAt(segments, x + ((e.clientX - box.left) / box.width) * w)?.month ?? null);
  };
  const setOpen = (open: boolean) => {
    const tip = tipRef.current;
    if (tip === null || openRef.current === open) return;
    if (open) tip.showPopover();
    else tip.hidePopover();
  };
  const title = spanTitle(span);
  const note = rowNote(span);
  const month = monthAt === null ? null : (segments.find((s) => s.month === monthAt) ?? null);
  return (
    // The tip is a descendant of the lane, so a mouse crossing from the button into the tip
    // never leaves it (the fallback's hide is the lane's).
    <span
      className="tl-lane"
      style={{ "--tl-anchor": anchor } as CSSProperties}
      onPointerLeave={
        HAS_INTEREST
          ? undefined
          : (e) => {
              if (e.pointerType === "mouse") setOpen(false);
            }
      }
    >
      <svg className="tl-bar" aria-hidden="true">
        {/* The axis's labelled ticks as hairlines down the row: a line always has its name
            above it. The left edge is the edge itself. */}
        {ticks.map(
          (t) =>
            t.x > 0 && (
              <line
                key={t.x}
                className="tl-gridline"
                x1={`${t.x}%`}
                x2={`${t.x}%`}
                y1="0"
                y2="100%"
              />
            ),
        )}
        <line className="tl-track" x1="0" x2="100%" y1={BAR_CY} y2={BAR_CY} />
        {/* The era, first Study Day to last, as the underlay — the heatmap's empty cell:
            both ends are data ends, so both wear the 4px rounding. A dormant month shows
            only this. Its height is the row's Study Days. */}
        <rect className="tl-span" x={`${x}%`} y={y} width={`${w}%`} height={h} rx="4" />
        {/* The 活動月, each on its step of green by its own share of days, cut to the era's
            rounded outline: a run's outer corners match the underlay while the cut between
            two runs stays square — the gap is the point. */}
        <clipPath id={clipId}>
          <rect x={`${x}%`} y={y} width={`${w}%`} height={h} rx="4" />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          {segments.map((s) => (
            <rect
              key={s.month}
              className={`tl-month l${thicknessLevel(s.thickness)}`}
              x={`${s.x}%`}
              y={y}
              width={`${s.w}%`}
              height={h}
            />
          ))}
        </g>
      </svg>
      <button
        type="button"
        className="tl-hit"
        style={{ insetInlineStart: `${x}%`, inlineSize: `${w}%` }}
        popoverTarget={tipId}
        {...{ interestfor: tipId }}
        aria-label={`${title} · ${note}`}
        onPointerDown={locate}
        onPointerMove={locate}
        onPointerEnter={
          HAS_INTEREST
            ? undefined
            : (e) => {
                if (e.pointerType === "mouse") setOpen(true);
              }
        }
        // Keyboard focus opens the tip as interest would; a tap's focus must not, or the
        // toggle that follows it would close what focus opened.
        onFocus={
          HAS_INTEREST
            ? undefined
            : (e) => {
                if (e.currentTarget.matches(":focus-visible")) setOpen(true);
              }
        }
        onBlur={HAS_INTEREST ? undefined : () => setOpen(false)}
      />
      <div
        id={tipId}
        popover="auto"
        className="tl-tip"
        ref={tipRef}
        onBeforeToggle={(e) => {
          openRef.current = e.newState === "open";
        }}
      >
        <strong>{note}</strong>
        <span>{title}</span>
        {month !== null && segments.length > 1 && <span>{monthTitle(month)}</span>}
      </div>
    </span>
  );
}

// The same fold as the server's tag key (worker/domain/tag.ts), so any spelling of a tag
// lands on it; the datalist makes the exact path the default.
const foldName = (raw: string) => raw.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

/**
 * View state around the chart. The axis — the 選んだタグ — is the page's state, not this
 * section's: the graph's taps write it and the quiz list reads the same set, so it arrives
 * as a controlled prop. Empty = every tag, one row each; one or more = that set's 内訳 (the
 * set itself, then set × each co-occurring tag). Every row is a fold of the same facts, so a
 * focus change or a deep dive costs no request.
 */
export function StudyTimelineSection(props: {
  facts: StudyFacts;
  /** The 選んだタグ — the axis. */
  focus: readonly StudyTag[];
  /** Replace the 選んだタグ: a row's chip means that one tag, すべてのタグへ means none. */
  onFocusChange: (tags: StudyTag[]) => void;
  /** クイズ別へ: the same tags already filter the quiz list, so this only travels. */
  onShowQuizzes: () => void;
  /** The other view is up: stay mounted — the deep dives are kept — but out of the page. */
  hidden?: boolean;
}) {
  const [adhoc, setAdhoc] = useState<AdhocEntry[]>([]);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);

  const { facts, focus } = props;
  const focusKey = rowKey(focus);

  // The axis moved (a chip here, a node in the graph, すべてのタグへ): drop the view-local
  // state before this render's output, so the old axis's deep dives never sit under the new
  // heading (the adjust-state-while-rendering pattern).
  const [shownFocusKey, setShownFocusKey] = useState(focusKey);
  if (shownFocusKey !== focusKey) {
    setShownFocusKey(focusKey);
    setAdhoc([]);
    setPickerFor(null);
    setPickError(null);
  }

  const base = useMemo(
    () =>
      timelineRows(
        facts,
        focus.map((t) => t.id),
      ),
    [facts, focus],
  );
  const options = useMemo(
    () => [...facts.tags].sort((a, b) => byText(a.name, b.name)),
    [facts.tags],
  );
  const rows = assembleRows(base, adhoc, (tags) => {
    const row = andRow(facts, tags);
    return row === null ? null : toSpan(row);
  });

  // A row's chip names one tag: the axis becomes that tag alone (a 導線, not a toggle — the
  // toggling is the graph's).
  const focusOn = (t: StudyTag) => {
    if (!(focus.length === 1 && focus[0]?.id === t.id)) props.onFocusChange([t]);
  };

  const addChip = (row: ChartRow, raw: string) => {
    const name = foldName(raw);
    const hit = options.find((t) => foldName(t.name) === name);
    if (name === "" || hit === undefined) {
      setPickError("その名前のタグが付いたクイズには、まだ回答がありません。");
      return;
    }
    if (row.tags.some((t) => t.id === hit.id)) {
      setPickError("そのタグはもうこの行にあります。");
      return;
    }
    const tags = [...row.tags, hit];
    const key = rowKey(tags);
    setPickerFor(null);
    setPickError(null);
    // Already drawn (as a row of the fold or an earlier deep dive): nothing to add.
    if (rows.some((r) => r.key === key)) return;
    setAdhoc((list) => [...list, { key, afterKey: row.key, tags }]);
  };
  const removeAdhoc = (key: string) => {
    // A removed row takes its own deep-dive chain with it.
    setAdhoc((list) => {
      const dead = new Set([key]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const a of list) {
          if (!dead.has(a.key) && dead.has(a.afterKey)) {
            dead.add(a.key);
            grew = true;
          }
        }
      }
      return list.filter((a) => !dead.has(a.key));
    });
  };

  const focused = focus.length > 0;
  return (
    <section className="card study-timeline" hidden={props.hidden}>
      <div className="tl-head">
        <h3>年表</h3>
        {focused && (
          <p className="tl-focus">
            <span>「{focus.map((t) => t.name).join(" × ")}」の内訳</span>
            <button type="button" onClick={props.onShowQuizzes}>
              クイズ別へ
            </button>
            <button type="button" onClick={() => props.onFocusChange([])}>
              すべてのタグへ
            </button>
          </p>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="meta">
          {!focused
            ? "タグ付きのクイズに挑戦すると、ここにタグごとの年表が育ちます。"
            : focus.length === 1
              ? "このタグが付いたクイズには、まだ回答がありません。"
              : "選んだタグを全部持つクイズには、まだ回答がありません。"}
        </p>
      ) : (
        <TimelineChart
          rows={rows}
          today={facts.today}
          onTagTap={focusOn}
          deepDive={
            !focused
              ? undefined
              : {
                  options,
                  openFor: pickerFor,
                  error: pickError,
                  onToggle: (key) => {
                    setPickerFor(key);
                    setPickError(null);
                  },
                  onPick: addChip,
                  onRemove: removeAdhoc,
                }
          }
        />
      )}
    </section>
  );
}
