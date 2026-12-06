// Private learning-dashboard metrics — pure, per-answer, activity-framed (ADR-0006).
// All counts are over the user's own `answer` rows (re-attempts included). No I/O.

import { jstDay, jstDayDate } from "./jst-day";

// Consecutive JST days with >=1 answer. `current` is the run ending at the most recent
// active day, alive only if that day is today or yesterday (grace until end of today);
// `longest` is the longest run ever.
export function computeStreak(
  answeredAtMs: number[],
  nowMs: number,
): { current: number; longest: number } {
  if (answeredAtMs.length === 0) return { current: 0, longest: 0 };
  const days = [...new Set(answeredAtMs.map(jstDay))].sort((a, b) => a - b);

  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    const cur = days[i] as number;
    const prev = days[i - 1] as number;
    run = cur === prev + 1 ? run + 1 : 1;
    if (run > longest) longest = run;
  }

  const today = jstDay(nowMs);
  const last = days[days.length - 1] as number;
  let current = 0;
  if (last === today || last === today - 1) {
    current = 1;
    for (let i = days.length - 1; i > 0; i--) {
      if ((days[i] as number) === (days[i - 1] as number) + 1) current++;
      else break;
    }
  }
  return { current, longest };
}

// One graded answer as the dashboard reads it: correctness, when, and the quiz it belongs to.
export type AnswerFact = { isCorrect: boolean; answeredAt: number; quizId: string };

// The answers of one quiz on one JST calendar day ("YYYY-MM-DD").
export type DayQuizTally = { day: string; quizId: string; correct: number; total: number };

// The dashboard's one fact table (ADR-0006 追記 2026-12-06): the user's answers bucketed by
// (JST day, quiz). Every figure is derived from these rows plus the quiz → tags map — the
// heatmap's cells (answers per day), the Study Days of a tag (the days one of its quizzes
// was answered), and the per-tag / per-quiz accuracy. An answer still counts toward every
// authored tag of its quiz (ADR-0016), now at the read: the SPA folds the rows by tag
// (src/lib/study-*.ts). Ascending by day, then quiz id, so the same answers give the same wire.
export function tallyByDayAndQuiz(answers: AnswerFact[]): DayQuizTally[] {
  const byDay = new Map<number, Map<string, { correct: number; total: number }>>();
  for (const a of answers) {
    const day = jstDay(a.answeredAt);
    const byQuiz = byDay.get(day) ?? new Map<string, { correct: number; total: number }>();
    const tally = byQuiz.get(a.quizId) ?? { correct: 0, total: 0 };
    tally.total++;
    if (a.isCorrect) tally.correct++;
    byQuiz.set(a.quizId, tally);
    byDay.set(day, byQuiz);
  }
  return [...byDay.entries()]
    .sort(([x], [y]) => x - y)
    .flatMap(([day, byQuiz]) => {
      const date = jstDayDate(day);
      return [...byQuiz.entries()]
        .sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))
        .map(([quizId, tally]) => ({ day: date, quizId, ...tally }));
    });
}
