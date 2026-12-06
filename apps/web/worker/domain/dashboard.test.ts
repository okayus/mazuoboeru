import { describe, expect, it } from "vitest";
import { type AnswerFact, computeStreak, tallyByDayAndQuiz } from "./dashboard";

// ms at ~12:00 JST on JST-day index `d` (3:00 UTC), safely inside that day.
const dayMs = (d: number) => d * 86_400_000 + 3 * 3_600_000;

describe("computeStreak", () => {
  it("is zero with no answers", () => {
    expect(computeStreak([], dayMs(100))).toEqual({ current: 0, longest: 0 });
  });
  it("counts a single active day as 1/1", () => {
    expect(computeStreak([dayMs(100)], dayMs(100))).toEqual({ current: 1, longest: 1 });
  });
  it("collapses multiple answers on the same JST day", () => {
    expect(computeStreak([dayMs(100), dayMs(100), dayMs(100)], dayMs(100))).toEqual({
      current: 1,
      longest: 1,
    });
  });
  it("counts a consecutive run ending today", () => {
    expect(computeStreak([dayMs(98), dayMs(99), dayMs(100)], dayMs(100))).toEqual({
      current: 3,
      longest: 3,
    });
  });
  it("keeps the current streak alive if the last day was yesterday", () => {
    expect(computeStreak([dayMs(98), dayMs(99)], dayMs(100))).toEqual({ current: 2, longest: 2 });
  });
  it("drops the current streak when the last active day is older than yesterday", () => {
    expect(computeStreak([dayMs(90), dayMs(91), dayMs(92)], dayMs(100))).toEqual({
      current: 0,
      longest: 3,
    });
  });
  it("computes longest across a gap independent of current", () => {
    // run 90-91 (2), gap, run 95-96-97 (3); now=97 → current 3, longest 3
    expect(
      computeStreak([dayMs(90), dayMs(91), dayMs(95), dayMs(96), dayMs(97)], dayMs(97)),
    ).toEqual({ current: 3, longest: 3 });
  });
});

describe("tallyByDayAndQuiz", () => {
  // 2026-09-03 12:00 JST and the minutes around the JST midnight that follows it.
  const noon = Date.parse("2026-09-03T03:00:00Z");
  const beforeMidnight = Date.parse("2026-09-03T14:59:59Z"); // 09-03 23:59:59 JST
  const midnight = Date.parse("2026-09-03T15:00:00Z"); // 09-04 00:00 JST
  const fact = (answeredAt: number, quizId: string, isCorrect: boolean): AnswerFact => ({
    answeredAt,
    quizId,
    isCorrect,
  });

  it("is empty with no answers", () => {
    expect(tallyByDayAndQuiz([])).toEqual([]);
  });

  it("buckets answers by JST calendar day and quiz — re-answers included (activity-framed)", () => {
    expect(
      tallyByDayAndQuiz([
        fact(noon, "qA", true),
        fact(noon, "qA", false),
        fact(beforeMidnight, "qA", true),
        fact(noon, "qB", false),
      ]),
    ).toEqual([
      { day: "2026-09-03", quizId: "qA", correct: 2, total: 3 },
      { day: "2026-09-03", quizId: "qB", correct: 0, total: 1 },
    ]);
  });

  it("cuts the day at JST midnight, not UTC", () => {
    expect(
      tallyByDayAndQuiz([fact(beforeMidnight, "qA", true), fact(midnight, "qA", true)]),
    ).toEqual([
      { day: "2026-09-03", quizId: "qA", correct: 1, total: 1 },
      { day: "2026-09-04", quizId: "qA", correct: 1, total: 1 },
    ]);
  });

  it("orders by day, then quiz id, whatever order the answers arrive in", () => {
    const rows = tallyByDayAndQuiz([
      fact(midnight, "qB", true),
      fact(noon, "qB", true),
      fact(midnight, "qA", false),
      fact(noon, "qA", true),
    ]);
    expect(rows.map((r) => `${r.day} ${r.quizId}`)).toEqual([
      "2026-09-03 qA",
      "2026-09-03 qB",
      "2026-09-04 qA",
      "2026-09-04 qB",
    ]);
  });

  it("sums to the overall answer count: each answer is in exactly one row", () => {
    const answers = [
      fact(noon, "qA", true),
      fact(noon, "qB", false),
      fact(midnight, "qA", false),
      fact(midnight, "qA", true),
    ];
    const rows = tallyByDayAndQuiz(answers);
    expect(rows.reduce((n, r) => n + r.total, 0)).toBe(answers.length);
    expect(rows.reduce((n, r) => n + r.correct, 0)).toBe(2);
  });
});
