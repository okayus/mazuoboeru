// The learning dashboard's facts as the SPA reads them, and the selection its figures share.
// The server sends one fact table — the caller's answers per (JST day, quiz), with each quiz's
// title and authored tags (GET /api/dashboard, ADR-0006 追記 2026-12-06) — and every figure is a
// pure fold of it: the heatmap (study-heatmap.ts), the study graph (study-graph.ts), the
// timeline (study-timeline.ts) and the per-quiz list below. Nothing here reads a clock: "today"
// is the server's.

import { itemsWithAllTags } from "@mazuoboeru/core";

export type StudyTag = { id: string; name: string };
export type StudyQuiz = { id: string; title: string; tagIds: readonly string[] };
/** The answers of one quiz on one JST day. */
export type StudyTally = { day: string; quizId: string; correct: number; total: number };
export type StudyFacts = {
  today: string;
  quizzes: readonly StudyQuiz[];
  tags: readonly StudyTag[];
  tallies: readonly StudyTally[];
};

/** 「72%」 — or 「—」 with nothing answered. */
export const pct = (correct: number, total: number): string =>
  total === 0 ? "—" : `${Math.round((correct / total) * 100)}%`;

/**
 * Code-unit order: the same on every engine, unlike localeCompare — the figures must not
 * reshuffle between a test and a browser.
 */
export const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

// ---- 選んだタグ: the one selection the graph writes and the timeline and the quiz list read.
// The graph's nodes and edges toggle it (a tap adds, the same tap again takes away); a chip
// on a timeline row replaces it with that one tag. Pure functions over the array; the state
// lives in the Dashboard view.

const has = (chosen: readonly StudyTag[], t: StudyTag) => chosen.some((c) => c.id === t.id);

/** A tag in, or the same tag out; the rest keep their order. */
export function toggleTag(chosen: readonly StudyTag[], t: StudyTag): StudyTag[] {
  return has(chosen, t) ? chosen.filter((c) => c.id !== t.id) : [...chosen, t];
}

/** An edge toggles its two ends as one: both in → both out; otherwise the missing end(s) join. */
export function togglePair(chosen: readonly StudyTag[], a: StudyTag, b: StudyTag): StudyTag[] {
  if (has(chosen, a) && has(chosen, b)) {
    return chosen.filter((c) => c.id !== a.id && c.id !== b.id);
  }
  return [...chosen, ...[a, b].filter((t) => !has(chosen, t))];
}

// ---- クイズ別: where the selection and a tapped day land.

export type QuizStat = { id: string; title: string; correct: number; total: number };

/**
 * Per-quiz accuracy over the answers the filter keeps: quizzes carrying EVERY chosen tag
 * (AND — the same rule as Related Tags), and, with a day, only that day's answers. A quiz
 * without an answer left is absent. Most-answered first, then by title, so the order is
 * stable. Activity-framed like every number here (ADR-0006): re-answers count.
 */
export function quizStats(
  facts: StudyFacts,
  filter: { tagIds: readonly string[]; day: string | null },
): QuizStat[] {
  const kept = new Map(
    itemsWithAllTags(facts.quizzes, filter.tagIds).map((q) => [q.id, q.title] as const),
  );
  const stats = new Map<string, QuizStat>();
  for (const t of facts.tallies) {
    if (filter.day !== null && t.day !== filter.day) continue;
    const title = kept.get(t.quizId);
    if (title === undefined) continue;
    const stat = stats.get(t.quizId) ?? { id: t.quizId, title, correct: 0, total: 0 };
    stat.correct += t.correct;
    stat.total += t.total;
    stats.set(t.quizId, stat);
  }
  return [...stats.values()].sort(
    (x, y) => y.total - x.total || byText(x.title, y.title) || byText(x.id, y.id),
  );
}
