import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { type Heatmap, levelOf } from "../lib/study-heatmap";
import { HeatmapChart } from "./StudyHeatmap";

// The SVG grid is pure output of props, so the layout — the part a browser would be eyeballed
// for — is asserted on the static markup. Effects (the scroll-to-today) don't run under
// renderToStaticMarkup, which is fine: this is about geometry, not behaviour.

/** A window of days as [answers, correct]. */
const series = (from: string, cells: [number, number][]): Heatmap => {
  const start = new Date(`${from}T00:00:00Z`);
  const days = cells.map(([count, correct], i) => {
    const d = new Date(start.getTime() + i * 86_400_000);
    return { day: d.toISOString().slice(0, 10), count, correct, level: levelOf(count) };
  });
  const last = days[days.length - 1];
  if (last === undefined) throw new Error("series needs at least one day");
  return {
    from,
    to: last.day,
    total: cells.reduce((n, c) => n + c[0], 0),
    correct: cells.reduce((n, c) => n + c[1], 0),
    days,
  };
};

/** A window whose days are all ties (or empty): counts alone, no lean. */
const even = (from: string, counts: number[]): Heatmap =>
  series(
    from,
    counts.map((count) => [count, count / 2]),
  );

const render = (data: Heatmap) =>
  renderToStaticMarkup(<HeatmapChart label="直近 1 年" data={data} onDayTap={() => {}} />);

describe("HeatmapChart lays weeks out as columns, Sunday first", () => {
  it("puts a Sunday `from` at the origin and wraps after Saturday", () => {
    // 2026-08-30 is a Sunday; 8 days = column 0 full + one cell in column 1.
    const html = render(even("2026-08-30", [0, 2, 2, 2, 2, 2, 0, 2]));
    // Cell x/y: gutter 22/14, step 13. First cell at (22, 14)…
    expect(html).toContain('x="22" y="14"');
    // …Saturday at row 6 (y = 14 + 6*13)…
    expect(html).toContain('x="22" y="92"');
    // …and day 8 opens column 1 back at row 0.
    expect(html).toContain('x="35" y="14"');
  });

  it("starts a mid-week `from` on its own weekday row", () => {
    // 2026-09-02 is a Wednesday (row 3): y = 14 + 3*13 = 53.
    const html = render(even("2026-09-02", [2]));
    expect(html).toContain('x="22" y="53"');
    expect(html).not.toContain('y="14"');
  });

  it("shades by the level ladder and marks today", () => {
    const html = render(even("2026-08-30", [0, 2, 6, 10, 20, 66]));
    for (const lv of [0, 1, 2, 3, 4]) expect(html).toContain(`class="heatmap-cell l${lv}"`);
    // 66 answers still wear the saturated shade, and the last day is today.
    expect(html).toContain('class="heatmap-cell l4 today"');
    expect(html.match(/today/g)).toHaveLength(1);
  });

  it("gives every cell its 「M/D · N 回答」 title and the figure its 計", () => {
    const html = render(even("2026-08-30", [0, 2, 4]));
    expect(html).toContain("<title>8/30 · 0 回答</title>");
    expect(html).toContain("<title>9/1 · 4 回答（正解 2・不正解 2）</title>");
    expect(html).toContain("計 6 回答");
  });

  it("labels a month at the column holding its 1st, leaving a partial lead month bare", () => {
    // Window starts Friday 8/28; September 1st (a Tuesday) falls in column 1, the column
    // opened by Sunday 8/30 — that column gets the 9月 label.
    const html = render(even("2026-08-28", [0, 0, 0, 0, 0, 2, 0]));
    expect(html).toContain(">9月</text>");
    expect(html).not.toContain(">8月</text>");
  });

  it("keeps weekday labels on 月・水・金", () => {
    const html = render(even("2026-08-30", [0]));
    for (const w of ["月", "水", "金"]) expect(html).toContain(`>${w}</text>`);
    expect(html).not.toContain(">日</text>");
  });
});

describe("HeatmapChart offers every cell as a button (a tap → that day's quizzes)", () => {
  const html = render(even("2026-08-30", [0, 2, 4]));

  it("names each cell with its day as the day chip will spell it, and its count", () => {
    // The name carries the year because a 53-week window can hold the same M/D twice.
    expect(html).toContain('aria-label="2026/08/30 · 0 回答"');
    expect(html).toContain('aria-label="2026/09/01 · 4 回答（正解 2・不正解 2）"');
    expect(html.match(/role="button"/g)).toHaveLength(3);
    expect(html).toContain('data-day="2026-09-01"');
  });

  it("keeps one tab stop — today — and parks the other cells at -1", () => {
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(html.match(/tabindex="-1"/g)).toHaveLength(2);
    expect(html).toMatch(/class="heatmap-cell l1 today"[^>]*tabindex="0"/);
  });

  it("is a group, not an image — an image's children would lose their button role", () => {
    expect(html).toContain('role="group"');
    expect(html).not.toContain('role="img"');
    // The axis text is for the eye; the cells carry the days.
    expect(html).toMatch(/<g aria-hidden="true">.*>9月<\/text>/);
  });
});

describe("HeatmapChart colours a day by its lean (色相は正誤の多い側、濃さは回答数のまま)", () => {
  // 9/1 leans 正解, 9/2 leans 不正解, 9/3 is a tie, 9/4 (today) is empty.
  const html = render(
    series("2026-09-01", [
      [3, 2],
      [2, 0],
      [2, 1],
      [0, 0],
    ]),
  );

  it("adds `right` / `wrong` to the leaning cells and nothing to a tie or an empty day", () => {
    expect(html).toContain('class="heatmap-cell l1 right"');
    expect(html).toContain('class="heatmap-cell l1 wrong"');
    expect(html).toContain('class="heatmap-cell l1"');
    expect(html).toContain('class="heatmap-cell l0 today"');
  });

  it("reads the two sides out with the count — name and tooltip — wherever there is an answer", () => {
    expect(html).toContain('aria-label="2026/09/01 · 3 回答（正解 2・不正解 1）"');
    expect(html).toContain("<title>9/1 · 3 回答（正解 2・不正解 1）</title>");
    expect(html).toContain('aria-label="2026/09/02 · 2 回答（正解 0・不正解 2）"');
    expect(html).toContain('aria-label="2026/09/04 · 0 回答"');
    expect(html).toContain("<title>9/4 · 0 回答</title>");
  });

  it("captions the window's accuracy next to 計 and puts it in the group's name", () => {
    // 7 answers in the window, 3 correct: 42.9 rounds to 43.
    expect(html).toContain('<span class="heatmap-total">計 7 回答</span>');
    expect(html).toContain('<span class="heatmap-accuracy">正答率 43%</span>');
    expect(html).toContain(
      'aria-label="直近 1 年: 2026-09-01 から 2026-09-04 のヒートマップ、計 7 回答、正答率 43%"',
    );
  });

  it("keeps the accuracy off an empty window (the legend still names the hues)", () => {
    const empty = render(even("2026-08-30", [0, 0]));
    expect(empty).not.toContain("heatmap-accuracy");
    expect(empty).toContain(
      'aria-label="直近 1 年: 2026-08-30 から 2026-08-31 のヒートマップ、計 0 回答"',
    );
  });

  it("adds the two hues to the legend, one swatch each", () => {
    expect(html).toMatch(/<i class="right"><\/i>正解が多い日/);
    expect(html).toMatch(/<i class="wrong"><\/i>不正解が多い日/);
    expect(html.match(/<i class="l[0-4]"><\/i>/g)).toHaveLength(5);
  });
});
