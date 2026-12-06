import { describe, expect, it } from "vitest";
import {
  byText,
  pct,
  quizStats,
  type StudyFacts,
  type StudyTag,
  togglePair,
  toggleTag,
} from "./study";

const tag = (id: string): StudyTag => ({ id, name: id });
const quiz = (id: string, tagIds: string[], title = id) => ({ id, title, tagIds });
const tally = (day: string, quizId: string, correct: number, total: number) => ({
  day,
  quizId,
  correct,
  total,
});

describe("pct", () => {
  it("rounds to a whole percentage, and has no number for nothing answered", () => {
    expect(pct(1, 3)).toBe("33%");
    expect(pct(2, 3)).toBe("67%");
    expect(pct(5, 5)).toBe("100%");
    expect(pct(0, 0)).toBe("—");
  });
});

describe("byText", () => {
  it("orders by code unit — the same in a test and in a browser", () => {
    expect(["b", "a", "B", "あ"].sort(byText)).toEqual(["B", "a", "b", "あ"]);
  });
});

describe("toggleTag / togglePair — the 選んだタグ", () => {
  const [a, b, c] = [tag("a"), tag("b"), tag("c")];

  it("adds a tag at the end, and the same tap takes it away", () => {
    expect(toggleTag([a], b)).toEqual([a, b]);
    expect(toggleTag([a, b, c], b)).toEqual([a, c]);
  });

  it("an edge adds its missing ends, and lets both go once both are in", () => {
    expect(togglePair([], a, b)).toEqual([a, b]);
    expect(togglePair([b], a, b)).toEqual([b, a]);
    expect(togglePair([a, c, b], a, b)).toEqual([c]);
  });
});

describe("quizStats — クイズ別, narrowed by the chosen tags and a day", () => {
  const facts: StudyFacts = {
    today: "2026-09-10",
    tags: [tag("go"), tag("web"), tag("db")],
    quizzes: [quiz("q1", ["go", "web"]), quiz("q2", ["go"]), quiz("q3", [])],
    tallies: [
      tally("2026-09-01", "q1", 3, 4),
      tally("2026-09-02", "q1", 1, 2),
      tally("2026-09-02", "q2", 5, 5),
      tally("2026-09-03", "q3", 0, 1),
    ],
  };
  const all = { tagIds: [], day: null };

  it("sums every answer per quiz, most-answered first — untagged quizzes included", () => {
    expect(quizStats(facts, all)).toEqual([
      { id: "q1", title: "q1", correct: 4, total: 6 },
      { id: "q2", title: "q2", correct: 5, total: 5 },
      { id: "q3", title: "q3", correct: 0, total: 1 },
    ]);
  });

  it("keeps the quizzes carrying EVERY chosen tag (AND)", () => {
    expect(quizStats(facts, { tagIds: ["go"], day: null }).map((q) => q.id)).toEqual(["q1", "q2"]);
    expect(quizStats(facts, { tagIds: ["go", "web"], day: null }).map((q) => q.id)).toEqual(["q1"]);
    expect(quizStats(facts, { tagIds: ["db"], day: null })).toEqual([]);
  });

  it("with a day, counts that day's answers only", () => {
    expect(quizStats(facts, { tagIds: [], day: "2026-09-02" })).toEqual([
      { id: "q2", title: "q2", correct: 5, total: 5 },
      { id: "q1", title: "q1", correct: 1, total: 2 },
    ]);
    expect(quizStats(facts, { tagIds: ["web"], day: "2026-09-02" })).toEqual([
      { id: "q1", title: "q1", correct: 1, total: 2 },
    ]);
    expect(quizStats(facts, { tagIds: [], day: "2026-09-09" })).toEqual([]);
  });

  it("breaks a tie in answers by title, then id — the order never shuffles", () => {
    const tied: StudyFacts = {
      ...facts,
      quizzes: [quiz("x2", [], "同じ題"), quiz("x1", [], "同じ題"), quiz("x3", [], "あ")],
      tallies: [
        tally("2026-09-01", "x2", 1, 2),
        tally("2026-09-01", "x1", 1, 2),
        tally("2026-09-01", "x3", 1, 2),
      ],
    };
    expect(quizStats(tied, all).map((q) => q.id)).toEqual(["x3", "x1", "x2"]);
  });
});
