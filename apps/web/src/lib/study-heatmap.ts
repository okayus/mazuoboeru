// 学習ヒートマップ (CONTEXT.md Study Heatmap): one cell per JST day, weeks as columns, the
// darkness the day's answers and the hue which of 正解 / 不正解 the day had more of. Ported from
// kokemusu's 総草 (docs/visualization.md §1 there); what differs is the unit — an Answer comes
// tens to a day, so the level ladder is this app's own.

import { addDays, dayIndex, dayOfIndex, slashDay, weekdayOf } from "./day-key";
import { pct, type StudyTally } from "./study";

/** 53 Sunday-start columns whose last one is the running week. */
const WEEKS = 53;

/** One cell: the day, its answers, how many were correct, and the 0..4 shade. */
export type HeatmapDay = { day: string; count: number; correct: number; level: number };

/** The window's dense day series with its totals. */
export type Heatmap = {
  from: string;
  to: string;
  total: number;
  correct: number;
  days: HeatmapDay[];
};

/**
 * The window the heatmap draws: `to` = today, `from` = the Sunday opening today's week, 52
 * weeks earlier.
 */
export function heatmapWindow(today: string): { from: string; to: string } {
  return { from: addDays(today, -(weekdayOf(today) + (WEEKS - 1) * 7)), to: today };
}

/**
 * The shade of a day. FIXED, not relative to the window's busiest day: the same darkness
 * means the same amount of answering on every account and in every window, and a past cell
 * never changes colour because other days grew. The steps follow how answers arrive — a few
 * from a Drill (1–4), about one quiz through (5–9), two (10–19), more (20+); measured on
 * 2026-12-06 they cut the busiest account's study days into 30 / 17 / 19 / 20.
 */
export function levelOf(count: number): number {
  if (count <= 0) return 0;
  if (count < 5) return 1;
  if (count < 10) return 2;
  if (count < 20) return 3;
  return 4;
}

/**
 * Fold the tallies into the dense ascending series the SVG draws; a day without an answer is a
 * 0 cell.
 */
export function buildHeatmap(tallies: readonly StudyTally[], today: string): Heatmap {
  const { from, to } = heatmapWindow(today);
  const byDay = new Map<string, { count: number; correct: number }>();
  let total = 0;
  let correct = 0;
  for (const t of tallies) {
    if (t.day < from || t.day > to) continue;
    const cell = byDay.get(t.day) ?? { count: 0, correct: 0 };
    cell.count += t.total;
    cell.correct += t.correct;
    byDay.set(t.day, cell);
    total += t.total;
    correct += t.correct;
  }
  const days: HeatmapDay[] = [];
  for (let i = dayIndex(from); i <= dayIndex(to); i++) {
    const day = dayOfIndex(i);
    const cell = byDay.get(day) ?? { count: 0, correct: 0 };
    days.push({ day, ...cell, level: levelOf(cell.count) });
  }
  return { from, to, total, correct, days };
}

/** Which way a day leans — the cell's hue. */
export type Lean = "right" | "wrong";

/**
 * More 正解 than 不正解 is `right`, the reverse `wrong`; a tie and an empty day are null and
 * keep the neutral green. Two 11px hues are all the grid can carry, so the counts themselves
 * ride in the cell's name and its tooltip.
 */
export function leanOf(correct: number, wrong: number): Lean | null {
  if (correct > wrong) return "right";
  if (wrong > correct) return "wrong";
  return null;
}

/** 「（正解 a・不正解 b）」 — spelled out once the day has an answer. */
const breakdown = (cell: Pick<HeatmapDay, "count" | "correct">) =>
  cell.count > 0 ? `（正解 ${cell.correct}・不正解 ${cell.count - cell.correct}）` : "";

/**
 * A cell's accessible name. The window is 53 weeks, so an M/D can occur twice in it — the
 * name carries the year, spelled the way the day chip reads once the cell is tapped, and the
 * day's two sides (the hue in words).
 */
export const cellName = (cell: HeatmapDay): string =>
  `${slashDay(cell.day)} · ${cell.count} 回答${breakdown(cell)}`;

/** The hover title: short, since the month labels are in view there. */
export const cellTitle = (cell: HeatmapDay): string =>
  `${+cell.day.slice(5, 7)}/${+cell.day.slice(8, 10)} · ${cell.count} 回答${breakdown(cell)}`;

/** The caption's 「正答率 x%」 over the window — null while the window holds no answer. */
export function accuracyNote(totals: { total: number; correct: number }): string | null {
  return totals.total === 0 ? null : `正答率 ${pct(totals.correct, totals.total)}`;
}

/**
 * The keyboard walk over the dense day series (index = days from `from`): ↑/↓ a day — one
 * row, wrapping into the neighbouring column at Sunday and Saturday — ←/→ a week — one
 * column — Home/End the window's ends. `null` for any other key; a step that would leave the
 * window stays put.
 */
export function walkTarget(key: string, index: number, length: number): number | null {
  switch (key) {
    case "Home":
      return 0;
    case "End":
      return length - 1;
    case "ArrowUp":
    case "ArrowDown":
    case "ArrowLeft":
    case "ArrowRight": {
      const step = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : key === "ArrowLeft" ? -7 : 7;
      const next = index + step;
      return next >= 0 && next < length ? next : index;
    }
    default:
      return null;
  }
}
