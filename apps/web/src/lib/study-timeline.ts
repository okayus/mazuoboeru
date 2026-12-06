// 年表 (CONTEXT.md Study Timeline): one horizontal bar per tag set — its first Study Day to its
// last — sorted by start day so it reads as a 年表. Ported from kokemusu's 石の年表
// (docs/visualization.md §8 there): the axis, the month segments, the fixed scales and the
// words are the same shape; the 量 is this app's Study Days, so 太さ ＝ 学習日数 and 濃さ ＝ the
// share of a month's days that were Study Days. This file is the fold (facts → rows) and the
// pure layout; views/StudyTimeline.tsx draws.

import { itemsWithAllTags } from "@mazuoboeru/core";
import {
  countDays,
  dayIndex,
  daysLabel,
  monthFirstDay,
  monthIndex,
  monthLastDay,
  slashMonth,
} from "./day-key";
import {
  byText,
  pct,
  type StudyFacts,
  type StudyQuiz,
  type StudyTag,
  type StudyTally,
} from "./study";

// ------------------------------------------------------------------ the fold

/**
 * Study Days per 活動月: the JST `YYYY-MM` and the row's Study Days in it. Sparse — only months
 * holding one — and ascending; they add up to the row's `amount`.
 */
export type MonthAmount = { month: string; amount: number };

/**
 * One row of the 年表: the tag set, its first and last Study Day, the answers given on its
 * quizzes (`count`, with `correct` of them right — the row's accuracy), its Study Days
 * (`amount`), and its 活動月.
 */
export type TimelineRow = {
  tags: StudyTag[];
  firstDay: string;
  lastDay: string;
  count: number;
  correct: number;
  amount: number;
  months: MonthAmount[];
};

/** Fold the tallies of a row's quizzes into the row; null when there is none. */
function foldRow(tags: StudyTag[], tallies: readonly StudyTally[]): TimelineRow | null {
  const first = tallies[0];
  if (first === undefined) return null;
  let firstDay = first.day;
  let lastDay = first.day;
  let count = 0;
  let correct = 0;
  // A day with several of the row's quizzes is one Study Day.
  const days = new Set<string>();
  for (const t of tallies) {
    if (t.day < firstDay) firstDay = t.day;
    if (t.day > lastDay) lastDay = t.day;
    count += t.total;
    correct += t.correct;
    days.add(t.day);
  }
  const perMonth = new Map<string, number>();
  for (const day of days) {
    const month = day.slice(0, 7);
    perMonth.set(month, (perMonth.get(month) ?? 0) + 1);
  }
  const months = [...perMonth]
    .sort(([a], [b]) => byText(a, b))
    .map(([month, amount]) => ({ month, amount }));
  return { tags, firstDay, lastDay, count, correct, amount: days.size, months };
}

function indexFacts(facts: StudyFacts) {
  const byQuiz = new Map<string, StudyTally[]>();
  for (const t of facts.tallies) {
    const list = byQuiz.get(t.quizId);
    if (list === undefined) byQuiz.set(t.quizId, [t]);
    else list.push(t);
  }
  return {
    tagById: new Map(facts.tags.map((t) => [t.id, t] as const)),
    talliesOf: (quizzes: readonly StudyQuiz[]) => quizzes.flatMap((q) => byQuiz.get(q.id) ?? []),
  };
}

/**
 * 年表 order: first day ascending; ties by the row's own tag — its last chip — so the order is
 * stable day-in day-out.
 */
function byStart(x: TimelineRow, y: TimelineRow): number {
  const tx = x.tags[x.tags.length - 1];
  const ty = y.tags[y.tags.length - 1];
  return (
    byText(x.firstDay, y.firstDay) ||
    byText(tx?.name ?? "", ty?.name ?? "") ||
    byText(tx?.id ?? "", ty?.id ?? "")
  );
}

/**
 * The 年表's rows. No focus = every tag the caller has answered, one row each, 開始日順.
 * With a focus — the 選んだタグ — the 内訳: the set itself first (the quizzes carrying ALL of
 * them, the same AND as the quiz list), then set × each other tag on those quizzes in 年表
 * order, every row's chips starting with the set in the order it was chosen. Empty when no
 * answered quiz carries the whole set — an unknown id lands here too.
 */
export function timelineRows(facts: StudyFacts, focusIds: readonly string[]): TimelineRow[] {
  const { tagById, talliesOf } = indexFacts(facts);
  if (focusIds.length === 0) {
    return facts.tags
      .flatMap((t) => {
        const row = foldRow([t], talliesOf(itemsWithAllTags(facts.quizzes, [t.id])));
        return row === null ? [] : [row];
      })
      .sort(byStart);
  }
  const set = focusIds.flatMap((id) => {
    const hit = tagById.get(id);
    return hit === undefined ? [] : [hit];
  });
  if (set.length !== focusIds.length) return [];
  const carrying = itemsWithAllTags(facts.quizzes, focusIds);
  const setRow = foldRow(set, talliesOf(carrying));
  if (setRow === null) return [];
  const chosen = new Set(focusIds);
  const others = [...new Set(carrying.flatMap((q) => q.tagIds))].filter((id) => !chosen.has(id));
  const rows = others.flatMap((id) => {
    const tag = tagById.get(id);
    if (tag === undefined) return [];
    const row = foldRow([...set, tag], talliesOf(itemsWithAllTags(carrying, [id])));
    return row === null ? [] : [row];
  });
  return [setRow, ...rows.sort(byStart)];
}

/**
 * The one AND row of a tag set — a deep dive's row. Null when no answered quiz carries them
 * all.
 */
export function andRow(facts: StudyFacts, tags: readonly StudyTag[]): TimelineRow | null {
  const { talliesOf } = indexFacts(facts);
  const carrying = itemsWithAllTags(
    facts.quizzes,
    tags.map((t) => t.id),
  );
  return foldRow([...tags], talliesOf(carrying));
}

// ---------------------------------------------------------------- pure layout

/** The shared x-axis of every bar: [first Study Day of any row, today]. */
export type Domain = { from: string; to: string };

/** A day range, first and last inclusive — all the bar geometry needs. */
export type DayRange = { firstDay: string; lastDay: string };

/** A row's data without its chips: what one bar draws and says. */
export type Span = DayRange & {
  count: number;
  correct: number;
  amount: number;
  months: MonthAmount[];
};

export const toSpan = (r: TimelineRow): Span => ({
  firstDay: r.firstDay,
  lastDay: r.lastDay,
  count: r.count,
  correct: r.correct,
  amount: r.amount,
  months: r.months,
});

/** One drawn row. `span: null` = no answered quiz carries the whole set (an empty AND row). */
export type ChartRow = {
  key: string;
  tags: StudyTag[];
  span: Span | null;
  adhoc?: boolean;
};

export function chartDomain(rows: readonly ChartRow[], today: string): Domain {
  let from = today;
  for (const r of rows) {
    if (r.span !== null && r.span.firstDay < from) from = r.span.firstDay;
  }
  return { from, to: today };
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/** A one-day row on a years-long axis must stay a visible dot: floor the width. */
const MIN_BAR_PCT = 1.2;

/**
 * Bar position as percentages of the domain, days as the unit (a bar covers its last day
 * fully — first and last day inclusive). Clamped: never thinner than MIN_BAR_PCT, never past
 * the right edge.
 */
export function barGeom(range: DayRange, domain: Domain): { x: number; w: number } {
  const total = countDays(domain.from, domain.to);
  let x = ((dayIndex(range.firstDay) - dayIndex(domain.from)) / total) * 100;
  let w = (countDays(range.firstDay, range.lastDay) / total) * 100;
  if (w < MIN_BAR_PCT) w = MIN_BAR_PCT;
  if (x + w > 100) x = 100 - w;
  return { x: round3(x), w: round3(w) };
}

/**
 * A drawn 活動月: its geometry, the days of the month the bar covers (`days`), and the share
 * of them that were Study Days (`thickness`, 0..1).
 */
export type MonthSegment = MonthAmount & { x: number; w: number; days: number; thickness: number };

/**
 * The month segments of a bar: one per 活動月, each cut to the span — the first and last are
 * partial months, so the segments' extent is the span's and the bar never grows past its
 * first or last Study Day. A month outside the span cannot come from the fold and is skipped
 * rather than drawn off the bar. Geometry is barGeom's, floor included, so an isolated month
 * stays a visible dot on a years-long axis; where the floor pushes a segment past the bar's
 * end, the SVG clips. The share is measured over the days the cut covers, so a first month
 * entered on its 20th is as dark as the full months that follow it.
 */
export function monthSegments(span: Span, domain: Domain): MonthSegment[] {
  const segments: MonthSegment[] = [];
  for (const m of span.months) {
    const first = monthFirstDay(m.month);
    const last = monthLastDay(m.month);
    const firstDay = first < span.firstDay ? span.firstDay : first;
    const lastDay = last > span.lastDay ? span.lastDay : last;
    if (lastDay < firstDay) continue;
    const days = countDays(firstDay, lastDay);
    segments.push({
      ...m,
      ...barGeom({ firstDay, lastDay }, domain),
      days,
      thickness: m.amount / days,
    });
  }
  return segments;
}

/**
 * The segment under a point of the lane (a percentage of the axis, as x and w are) — the tip's
 * month line.
 */
export function segmentAt(segments: readonly MonthSegment[], at: number): MonthSegment | null {
  for (const s of segments) {
    if (at >= s.x && at <= s.x + s.w) return s;
  }
  return null;
}

/**
 * The lane is as tall as its row (the gridlines run through it), and the bar sits on the
 * chips' line: ROW_PAD is `.tl-rowhead`'s block padding and CHIP_H the chip's min-height
 * (index.css), so the track runs through the middle of the first line of chips whatever
 * wraps under them.
 */
const ROW_PAD = 4;
const CHIP_H = 28;
/** The track's y — the centre of every bar — in the lane's px. */
export const BAR_CY = ROW_PAD + CHIP_H / 2;

// 太さ ＝ 学習日数: the bar's height grows with the square root of the row's Study Days from
// a floor and caps — the graph's nodeRadius law, so a tag's node and its row swell on the
// same terms. One day is 4px, thirty 10px; the 15px cap is reached at 100 days.
const H_MIN = 3;
const H_GROW = 1.2;
const H_MAX = 15;

/** The bar's height in whole px for a row's Study Days. */
export const barThickness = (amount: number): number =>
  Math.round(Math.min(H_MAX, H_MIN + H_GROW * Math.sqrt(amount)));

/**
 * 濃さ ＝ the share of days studied: the heatmap's four steps (--moss-1 … 4) — たまに (up to
 * a day in five), 半分まで, ほぼ毎日, and 毎日. A dormant month wears --moss-0, the empty cell.
 */
export function thicknessLevel(thickness: number): 1 | 2 | 3 | 4 {
  if (thickness >= 1) return 4;
  if (thickness > 0.5) return 3;
  if (thickness > 0.2) return 2;
  return 1;
}

export type AxisTick = { x: number; label: string };

/** Domains up to ~13 months tick by month; wider ones by year. */
const MONTH_TICKS_MAX_DAYS = 400;
/**
 * Tick intervals in months, calendar-aligned: a month boundary survives at interval k when
 * its month index (year × 12 + month) is a multiple of k — 1・3・6 か月, then
 * 1・2・5・10・20・50 年. Round years are how a 年表's spine reads; counting back from the
 * newest tick would drift with today.
 */
const TICK_LADDER = [1, 3, 6, 12, 24, 60, 120, 240, 600];
/**
 * Label widths at `.tl-axis text`'s 9px: a CJK glyph is its em (9px); a digit runs
 * 4.5–5.7px across system-ui fonts, so lean towards the wide end — a too-wide estimate thins
 * one step early at a boundary, a too-narrow one eats the air between neighbours. An
 * estimate, not a measurement: the labels are digits + 年 / 月 / 今日 only, and measuring
 * would mean rendering before deciding what to render.
 */
const DIGIT_PX = 5.5;
const GLYPH_PX = 9;
const LABEL_GAP_PX = 8;
export const TODAY_LABEL = "今日";

export function labelPx(label: string): number {
  let px = 0;
  for (const ch of label) px += ch >= "0" && ch <= "9" ? DIGIT_PX : GLYPH_PX;
  return px;
}

/**
 * Left edge of a tick's label, in px, on an axis `axisPx` wide (labels are start-anchored at
 * x).
 */
const labelLeft = (tick: AxisTick, axisPx: number) => (tick.x / 100) * axisPx;

/** True when no label runs into the one after it. */
const labelsClear = (ticks: readonly AxisTick[], axisPx: number) =>
  ticks.every((tick, i) => {
    const prev = ticks[i - 1];
    return (
      prev === undefined ||
      labelLeft(prev, axisPx) + labelPx(prev.label) + LABEL_GAP_PX <= labelLeft(tick, axisPx)
    );
  });

/** The left edge's label: the year and month the axis opens on — 「2026年6月」. */
export const fromLabel = (from: string): string => `${+from.slice(0, 4)}年${+from.slice(5, 7)}月`;

/**
 * The axis labels for an axis `axisPx` CSS pixels wide. Both edges are named: the left one
 * wears the year and month the axis opens on, 今日 owns the right edge, and a month boundary
 * that would run into either yields. Every other month boundary in the domain is a candidate
 * (a January wears its year — that is the 年表's spine); then the ladder coarsens the
 * interval until no label runs into its neighbour. An unknown width (0) leaves only 今日, as
 * does an axis too narrow for the left label to clear it.
 */
export function axisTicks(domain: Domain, axisPx: number): AxisTick[] {
  const total = countDays(domain.from, domain.to);
  const finest = total <= MONTH_TICKS_MAX_DAYS ? 1 : 12;
  const todayLeft = axisPx - labelPx(TODAY_LABEL) - LABEL_GAP_PX;
  const left: AxisTick = { x: 0, label: fromLabel(domain.from) };
  if (labelPx(left.label) > todayLeft) return [];
  const leftRight = labelPx(left.label) + LABEL_GAP_PX;
  // Walk the 1sts from the first month boundary at or after `from` (a `from` on a 1st is
  // that boundary, and the edge label absorbs it).
  let y = +domain.from.slice(0, 4);
  let m = +domain.from.slice(5, 7);
  if (domain.from.slice(8, 10) !== "01") {
    m += 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
  }
  const candidates: (AxisTick & { month: number })[] = [];
  for (;;) {
    const day = `${y}-${String(m).padStart(2, "0")}-01`;
    if (day > domain.to) break;
    const x = round3(((dayIndex(day) - dayIndex(domain.from)) / total) * 100);
    const label = m === 1 ? `${y}年` : `${m}月`;
    const px = (x / 100) * axisPx;
    if (px >= leftRight && px + labelPx(label) <= todayLeft) {
      candidates.push({ x, label, month: monthIndex(day) });
    }
    m += 1;
    if (m === 13) {
      m = 1;
      y += 1;
    }
  }
  for (const interval of TICK_LADDER) {
    if (interval < finest) continue;
    const kept = candidates.filter((t) => t.month % interval === 0);
    if (labelsClear(kept, axisPx)) return [left, ...kept.map(({ x, label }) => ({ x, label }))];
  }
  return [left];
}

// ---------------------------------------------------------------- the words

/**
 * 「学習 N 日 · 正答率 x%」: what the bar's height encodes, and the number the row is read
 * for. The tip's first line and the tail of the bar's label; the answers stay in spanTitle.
 */
export function rowNote(span: Span): string {
  return `学習 ${span.amount} 日 · 正答率 ${pct(span.correct, span.count)}`;
}

/**
 * The tip's days line: the 時代's days, the answers, and — once the span crosses a month —
 * how many of its months saw a Study Day, which is what the segments show and the only place
 * a screen reader hears it.
 */
export function spanTitle(span: Span): string {
  const base = `${daysLabel(span.firstDay, span.lastDay)} · ${span.count} 回答`;
  const crossed = monthIndex(span.lastDay) - monthIndex(span.firstDay) + 1;
  return crossed > 1 ? `${base} · 活動 ${span.months.length}/${crossed} か月` : base;
}

/**
 * The tip's month line: the 活動月 under the pointer, and how many of the days the bar covers
 * in it were Study Days.
 */
export function monthTitle(s: Pick<MonthSegment, "month" | "amount" | "days">): string {
  return `${slashMonth(s.month)} · ${s.days} 日のうち ${s.amount} 日`;
}

/**
 * The row's 時代 in words: 「2026/06 〜 2026/12」, the months of its first and last Study
 * Day, one month named once. What the bar's position encodes, readable without carrying it
 * up to the axis.
 */
export function eraLabel(range: DayRange): string {
  const first = slashMonth(range.firstDay);
  const last = slashMonth(range.lastDay);
  return first === last ? first : `${first} 〜 ${last}`;
}

// ---------------------------------------------- rows = the fold + ad-hoc deep dives

/** An ad-hoc deep-dive row: lives only in the view, slotted after the row it deepens. */
export type AdhocEntry = { key: string; afterKey: string; tags: StudyTag[] };

export const rowKey = (tags: readonly StudyTag[]): string => tags.map((t) => t.id).join("+");

/**
 * Interleave: the fold's rows in their order, each ad-hoc row right below the row it was
 * derived from (chains nest). An orphaned anchor (the facts changed under it) falls to the
 * end rather than vanishing. `spanOf` folds an ad-hoc set from the same facts — null when no
 * answered quiz carries it.
 */
export function assembleRows(
  base: readonly TimelineRow[],
  adhoc: readonly AdhocEntry[],
  spanOf: (tags: readonly StudyTag[]) => Span | null,
): ChartRow[] {
  const rows: ChartRow[] = base.map((r) => ({
    key: rowKey(r.tags),
    tags: r.tags,
    span: toSpan(r),
  }));
  for (const a of adhoc) {
    const i = rows.findIndex((r) => r.key === a.afterKey);
    const row: ChartRow = { key: a.key, tags: a.tags, span: spanOf(a.tags), adhoc: true };
    rows.splice(i === -1 ? rows.length : i + 1, 0, row);
  }
  return rows;
}
