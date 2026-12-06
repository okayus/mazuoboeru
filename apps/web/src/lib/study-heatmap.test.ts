import { describe, expect, it } from "vitest";
import {
  accuracyNote,
  buildHeatmap,
  cellName,
  cellTitle,
  heatmapWindow,
  leanOf,
  levelOf,
  walkTarget,
} from "./study-heatmap";

const tally = (day: string, quizId: string, correct: number, total: number) => ({
  day,
  quizId,
  correct,
  total,
});

describe("heatmapWindow — 53 Sunday-start columns ending in the running week", () => {
  it("opens on the Sunday 52 weeks before today's week", () => {
    // 2026-12-06 is a Sunday: the last column holds that one day.
    expect(heatmapWindow("2026-12-06")).toEqual({ from: "2025-12-07", to: "2026-12-06" });
    // 2026-09-02 is a Wednesday: its week opened on 08-30, 52 weeks after 2025-08-31.
    expect(heatmapWindow("2026-09-02")).toEqual({ from: "2025-08-31", to: "2026-09-02" });
  });
});

describe("levelOf — a fixed ladder, not relative to the busiest day", () => {
  it.each([
    [0, 0],
    [1, 1],
    [4, 1],
    [5, 2],
    [9, 2],
    [10, 3],
    [19, 3],
    [20, 4],
    [65, 4],
  ])("%i answers → level %i", (count, level) => {
    expect(levelOf(count)).toBe(level);
  });
});

describe("buildHeatmap", () => {
  const today = "2026-09-02";

  it("draws every day of the window, empty ones as 0 cells", () => {
    const map = buildHeatmap([], today);
    expect(map.days).toHaveLength(52 * 7 + 4); // 52 full weeks + Sun–Wed
    expect(map.days[0]).toEqual({ day: "2025-08-31", count: 0, correct: 0, level: 0 });
    expect(map.days[map.days.length - 1]?.day).toBe(today);
    expect(map.total).toBe(0);
  });

  it("sums a day's answers over its quizzes, and the window's totals over its days", () => {
    const map = buildHeatmap(
      [
        tally("2026-09-01", "q1", 3, 4),
        tally("2026-09-01", "q2", 2, 6),
        tally("2026-09-02", "q1", 1, 1),
      ],
      today,
    );
    const cell = (day: string) => map.days.find((d) => d.day === day);
    expect(cell("2026-09-01")).toEqual({ day: "2026-09-01", count: 10, correct: 5, level: 3 });
    expect(cell("2026-09-02")).toEqual({ day: "2026-09-02", count: 1, correct: 1, level: 1 });
    expect(map.total).toBe(11);
    expect(map.correct).toBe(6);
  });

  it("leaves what lies outside the window out of the cells and the totals", () => {
    const map = buildHeatmap(
      [tally("2025-08-30", "q1", 1, 1), tally("2025-08-31", "q1", 1, 2)],
      today,
    );
    expect(map.total).toBe(2);
    expect(map.days[0]?.count).toBe(2);
  });
});

describe("leanOf — the hue is the majority side, and a tie is no hue", () => {
  it.each([
    [2, 1, "right"],
    [1, 0, "right"],
    [0, 3, "wrong"],
    [1, 1, null],
    [0, 0, null],
  ] as const)("(%i 正解, %i 不正解) → %s", (correct, wrong, lean) => {
    expect(leanOf(correct, wrong)).toBe(lean);
  });
});

describe("cellName / cellTitle — the count and its two sides in words", () => {
  it("names the day with its year, and spells the sides once there is an answer", () => {
    const cell = { day: "2026-09-01", count: 3, correct: 2, level: 1 };
    expect(cellName(cell)).toBe("2026/09/01 · 3 回答（正解 2・不正解 1）");
    expect(cellTitle(cell)).toBe("9/1 · 3 回答（正解 2・不正解 1）");
  });

  it("says only the count on an empty day", () => {
    const cell = { day: "2026-09-05", count: 0, correct: 0, level: 0 };
    expect(cellName(cell)).toBe("2026/09/05 · 0 回答");
    expect(cellTitle(cell)).toBe("9/5 · 0 回答");
  });
});

describe("accuracyNote — the caption's 正答率 over the window", () => {
  it("rounds to a whole percentage, and is nothing while the window is empty", () => {
    expect(accuracyNote({ total: 8, correct: 5 })).toBe("正答率 63%");
    expect(accuracyNote({ total: 0, correct: 0 })).toBeNull();
  });
});

describe("walkTarget — the arrow keys walk the dense day series", () => {
  it("↑↓ step a day, ←→ a week, Home/End the window's ends", () => {
    expect(walkTarget("ArrowUp", 10, 30)).toBe(9);
    expect(walkTarget("ArrowDown", 10, 30)).toBe(11);
    expect(walkTarget("ArrowLeft", 10, 30)).toBe(3);
    expect(walkTarget("ArrowRight", 10, 30)).toBe(17);
    expect(walkTarget("Home", 10, 30)).toBe(0);
    expect(walkTarget("End", 10, 30)).toBe(29);
  });

  it("stays put at the window's edges and is no walk for other keys", () => {
    expect(walkTarget("ArrowUp", 0, 30)).toBe(0);
    expect(walkTarget("ArrowLeft", 3, 30)).toBe(3);
    expect(walkTarget("ArrowRight", 25, 30)).toBe(25);
    expect(walkTarget("ArrowDown", 29, 30)).toBe(29);
    expect(walkTarget("Enter", 10, 30)).toBeNull();
    expect(walkTarget(" ", 10, 30)).toBeNull();
    expect(walkTarget("Tab", 10, 30)).toBeNull();
  });
});
