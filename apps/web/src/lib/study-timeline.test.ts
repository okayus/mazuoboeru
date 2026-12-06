import { describe, expect, it } from "vitest";
import type { StudyFacts, StudyTag } from "./study";
import {
  type AdhocEntry,
  andRow,
  assembleRows,
  axisTicks,
  barGeom,
  barThickness,
  chartDomain,
  type ChartRow,
  eraLabel,
  labelPx,
  type MonthAmount,
  monthSegments,
  monthTitle,
  rowNote,
  segmentAt,
  type Span,
  spanTitle,
  thicknessLevel,
  timelineRows,
  type TimelineRow,
} from "./study-timeline";

const tag = (id: string, name = id): StudyTag => ({ id, name });
const m = (month: string, amount = 1): MonthAmount => ({ month, amount });
/** A span whose answers are its Study Days, all correct, unless said otherwise. */
const span = (
  firstDay: string,
  lastDay: string,
  amount: number,
  months: MonthAmount[] = [],
  count: number = amount,
  correct: number = count,
): Span => ({ firstDay, lastDay, count, correct, amount, months });
const chartRow = (id: string, s: ChartRow["span"]): ChartRow => ({
  key: id,
  tags: [tag(id)],
  span: s,
});

// ------------------------------------------------------------------ the fold

describe("timelineRows / andRow — the facts folded into rows", () => {
  const tally = (day: string, quizId: string, correct: number, total: number) => ({
    day,
    quizId,
    correct,
    total,
  });
  const facts: StudyFacts = {
    today: "2026-09-03",
    tags: [tag("go"), tag("web"), tag("db"), tag("css")],
    quizzes: [
      { id: "q1", title: "q1", tagIds: ["go", "web"] },
      { id: "q2", title: "q2", tagIds: ["go"] },
      { id: "q3", title: "q3", tagIds: ["db"] },
      { id: "q4", title: "q4", tagIds: ["go", "web", "css"] },
    ],
    tallies: [
      tally("2026-01-15", "q3", 1, 2),
      tally("2026-02-01", "q4", 0, 5),
      tally("2026-03-05", "q1", 2, 4),
      tally("2026-03-05", "q2", 1, 1),
      tally("2026-04-10", "q1", 3, 3),
    ],
  };
  const keys = (rows: TimelineRow[]) => rows.map((r) => r.tags.map((t) => t.id).join("+"));

  it("gives every answered tag one row, 開始日順 — ties by name", () => {
    const rows = timelineRows(facts, []);
    expect(keys(rows)).toEqual(["db", "css", "go", "web"]);
    // go: q1, q2 and q4 — 03-05 holds two of its quizzes and is one Study Day.
    expect(rows[2]).toEqual({
      tags: [tag("go")],
      firstDay: "2026-02-01",
      lastDay: "2026-04-10",
      count: 13,
      correct: 6,
      amount: 3,
      months: [m("2026-02"), m("2026-03"), m("2026-04")],
    });
    expect(rows[0]).toEqual({
      tags: [tag("db")],
      firstDay: "2026-01-15",
      lastDay: "2026-01-15",
      count: 2,
      correct: 1,
      amount: 1,
      months: [m("2026-01")],
    });
  });

  it("counts a month's Study Days, not its answers", () => {
    const busy: StudyFacts = {
      ...facts,
      tallies: [
        tally("2026-03-01", "q2", 1, 9),
        tally("2026-03-02", "q2", 1, 1),
        tally("2026-03-02", "q1", 1, 1),
        tally("2026-05-20", "q2", 1, 1),
      ],
    };
    const go = timelineRows(busy, []).find((r) => r.tags[0]?.id === "go");
    expect(go?.months).toEqual([m("2026-03", 2), m("2026-05", 1)]);
    expect(go?.amount).toBe(3);
    expect(go?.count).toBe(12);
  });

  it("with a focus, puts the set first and then set × each co-occurring tag", () => {
    const rows = timelineRows(facts, ["go"]);
    expect(keys(rows)).toEqual(["go", "go+css", "go+web"]);
    // go × web: the quizzes carrying both (q1, q4).
    expect(rows[2]).toMatchObject({
      firstDay: "2026-02-01",
      lastDay: "2026-04-10",
      count: 12,
      correct: 5,
      amount: 3,
    });
    expect(rows[1]).toMatchObject({
      firstDay: "2026-02-01",
      lastDay: "2026-02-01",
      count: 5,
      correct: 0,
      amount: 1,
    });
  });

  it("narrows with every tag added to the focus, chips in the order chosen", () => {
    expect(keys(timelineRows(facts, ["web", "go"]))).toEqual(["web+go", "web+go+css"]);
  });

  it("is empty when no answered quiz carries the whole set, or the id is unknown", () => {
    expect(timelineRows(facts, ["db", "go"])).toEqual([]);
    expect(timelineRows(facts, ["zz"])).toEqual([]);
  });

  it("folds one AND row for a deep dive, or null when nothing carries the set", () => {
    expect(andRow(facts, [tag("go"), tag("css")])).toEqual({
      tags: [tag("go"), tag("css")],
      firstDay: "2026-02-01",
      lastDay: "2026-02-01",
      count: 5,
      correct: 0,
      amount: 1,
      months: [m("2026-02")],
    });
    expect(andRow(facts, [tag("db"), tag("go")])).toBeNull();
  });
});

// ---------------------------------------------------------------- pure layout

describe("barGeom — days as the unit, percentages of [domain.from, today]", () => {
  const domain = { from: "2026-09-01", to: "2026-09-10" }; // 10 days

  it("covers first through last day inclusive", () => {
    expect(barGeom(span("2026-09-01", "2026-09-05", 1), domain)).toEqual({ x: 0, w: 50 });
    expect(barGeom(span("2026-09-06", "2026-09-06", 1), domain)).toEqual({ x: 50, w: 10 });
    expect(barGeom(span("2026-09-01", "2026-09-10", 1), domain)).toEqual({ x: 0, w: 100 });
  });

  it("floors a one-day row on a years-long axis to a visible dot", () => {
    const years = { from: "2020-01-01", to: "2026-12-31" };
    const { w } = barGeom(span("2023-06-01", "2023-06-01", 1), years);
    expect(w).toBe(1.2);
  });

  it("keeps a floored bar at the right edge inside the axis", () => {
    const years = { from: "2020-01-01", to: "2026-12-31" };
    expect(barGeom(span("2026-12-31", "2026-12-31", 1), years)).toEqual({ x: 98.8, w: 1.2 });
  });
});

describe("monthSegments — the 活動月 cut to the span, on the bar's own axis", () => {
  const domain = { from: "2026-01-01", to: "2026-03-31" }; // 90 days

  it("cuts the first and last months to the span and leaves a dormant month unpainted", () => {
    const s = span("2026-01-15", "2026-03-10", 5, [m("2026-01", 3), m("2026-03", 2)]);
    expect(monthSegments(s, domain)).toEqual([
      // Jan 15–31 = 17 days, starting on day 14 of the axis; 3 Study Days in the 17 it covers.
      { month: "2026-01", amount: 3, x: 15.556, w: 18.889, days: 17, thickness: 3 / 17 },
      // Mar 1–10 = 10 days from day 59; February is not there.
      { month: "2026-03", amount: 2, x: 65.556, w: 11.111, days: 10, thickness: 0.2 },
    ]);
  });

  it("paints an interior month whole, its share over the whole month", () => {
    const s = span("2026-01-15", "2026-03-10", 6, [m("2026-01"), m("2026-02", 4), m("2026-03")]);
    expect(monthSegments(s, domain)[1]).toEqual({
      month: "2026-02",
      amount: 4,
      x: 34.444,
      w: 31.111,
      days: 28,
      thickness: 4 / 28,
    });
  });

  it("measures a partial first month over its own days — half of 12 is as dark as half of 28", () => {
    const s = span("2026-01-20", "2026-03-10", 20, [m("2026-01", 6), m("2026-02", 14)]);
    expect(monthSegments(s, domain).map((seg) => seg.thickness)).toEqual([0.5, 0.5]);
  });

  it("skips a month the span does not reach instead of drawing off the bar", () => {
    const s = span("2026-02-01", "2026-02-10", 1, [m("2025-12"), m("2026-02")]);
    expect(monthSegments(s, domain).map((seg) => seg.month)).toEqual(["2026-02"]);
  });

  it("floors an isolated month on a years-long axis to the same visible dot as a bar", () => {
    const years = { from: "2016-01-01", to: "2026-12-31" };
    const s = span("2016-01-01", "2026-12-31", 2, [m("2019-06"), m("2026-12")]);
    const segs = monthSegments(s, years);
    expect(segs.map((seg) => seg.w)).toEqual([1.2, 1.2]);
    // The floored last month stays inside the axis, like a floored bar.
    expect(segs[1]?.x).toBe(98.8);
  });
});

describe("chartDomain", () => {
  it("spans the earliest first Study Day to today, skipping empty rows", () => {
    const rows = [
      chartRow("a", span("2026-03-05", "2026-04-01", 3)),
      chartRow("b", span("2026-01-15", "2026-02-01", 2)),
      chartRow("empty", null),
    ];
    expect(chartDomain(rows, "2026-09-03")).toEqual({ from: "2026-01-15", to: "2026-09-03" });
  });

  it("collapses to today alone when nothing has a span", () => {
    expect(chartDomain([chartRow("empty", null)], "2026-09-03")).toEqual({
      from: "2026-09-03",
      to: "2026-09-03",
    });
  });
});

describe("axisTicks — labels for an axis of a given pixel width", () => {
  const labels = (domain: Parameters<typeof axisTicks>[0], axisPx: number) =>
    axisTicks(domain, axisPx).map((t) => t.label);

  it("estimates a label's width from its glyphs: 5.5px a digit, 9px a CJK glyph", () => {
    expect(labelPx("2026年")).toBe(31);
    expect(labelPx("12月")).toBe(20);
    expect(labelPx("今日")).toBe(18);
  });

  it("ticks by month on a short domain, naming the year at January", () => {
    // 106 days on 400px: the edge names 2026年11月, 12月 (x ≈ 10%) would run into it and
    // 3月 (x ≈ 95%) into 今日; the months between fit.
    expect(labels({ from: "2026-11-20", to: "2027-03-05" }, 400)).toEqual([
      "2026年11月",
      "2027年",
      "2月",
    ]);
  });

  it("yields to 今日 by pixels, not by a fixed zone", () => {
    // The same domain on 120px: 2027年 (x ≈ 40%) now starts inside the edge label's room
    // and 2月 (x ≈ 69%) ends inside 今日's — the edges alone.
    expect(labels({ from: "2026-11-20", to: "2027-03-05" }, 120)).toEqual(["2026年11月"]);
  });

  it("coarsens months to calendar quarters when neighbours would touch", () => {
    // 288 days on 200px: 12月, 2026年 and 2月 sit inside the edge label's room, and from 3月
    // on single months touch, so the ladder steps to the quarters 1・4・7・10月.
    expect(labels({ from: "2025-11-20", to: "2026-09-03" }, 200)).toEqual([
      "2025年11月",
      "4月",
      "7月",
    ]);
  });

  it("ticks by year on a multi-year domain", () => {
    expect(labels({ from: "2020-01-15", to: "2026-09-03" }, 600)).toEqual([
      "2020年1月",
      "2021年",
      "2022年",
      "2023年",
      "2024年",
      "2025年",
      "2026年",
    ]);
  });

  it("drops the last year rather than let it run into 今日", () => {
    // 2026年 starts at x ≈ 90%: on 400px its 29px would reach the 今日 label.
    expect(labels({ from: "2020-01-15", to: "2026-09-03" }, 400)).toEqual([
      "2020年1月",
      "2021年",
      "2022年",
      "2023年",
      "2024年",
      "2025年",
    ]);
  });

  it("thins years on a narrow axis to a calendar-aligned interval", () => {
    // ~30px per year on 200px: 2021 sits in the edge label's room, single years collide,
    // even years clear.
    expect(labels({ from: "2020-01-15", to: "2026-09-03" }, 200)).toEqual([
      "2020年1月",
      "2022年",
      "2024年",
    ]);
    // 27 years on 360px: the edge absorbs 2000年 (the axis opens on a 1st), 1 and 2
    // collide, 5 clears; 2025 yields to 今日.
    expect(labels({ from: "2000-01-01", to: "2026-09-03" }, 360)).toEqual([
      "2000年1月",
      "2005年",
      "2010年",
      "2015年",
      "2020年",
    ]);
  });

  it("names the edge even on a one-day domain, and nothing on an unmeasured or too-narrow axis", () => {
    expect(labels({ from: "2026-09-03", to: "2026-09-03" }, 600)).toEqual(["2026年9月"]);
    expect(labels({ from: "2000-01-01", to: "2026-09-03" }, 0)).toEqual([]);
    // 60px: 今日 leaves 34px and the edge label needs 45.5 — 今日 alone.
    expect(labels({ from: "2000-01-01", to: "2026-09-03" }, 60)).toEqual([]);
  });
});

describe("segmentAt — the segment under a point of the axis", () => {
  const seg = (month: string, x: number, w: number) => ({
    month,
    amount: 1,
    x,
    w,
    days: 1,
    thickness: 1,
  });
  const segs = [seg("2026-01", 10, 20), seg("2026-03", 50, 5)];

  it("finds the segment whose extent holds the point, ends included", () => {
    expect(segmentAt(segs, 10)?.month).toBe("2026-01");
    expect(segmentAt(segs, 30)?.month).toBe("2026-01");
    expect(segmentAt(segs, 52)?.month).toBe("2026-03");
  });

  it("is null over a dormant month or off the era", () => {
    expect(segmentAt(segs, 40)).toBeNull();
    expect(segmentAt(segs, 5)).toBeNull();
    expect(segmentAt([], 5)).toBeNull();
  });
});

describe("barThickness — 太さ ＝ 学習日数, the graph's √ law on a 20px lane", () => {
  it("gives one day 4px, thirty 10px, and caps at 15px from 100", () => {
    expect(barThickness(1)).toBe(4);
    expect(barThickness(6)).toBe(6);
    expect(barThickness(30)).toBe(10);
    expect(barThickness(100)).toBe(15);
    expect(barThickness(400)).toBe(15);
  });
});

describe("thicknessLevel — 濃さ ＝ the share of days studied, on the heatmap's four steps", () => {
  it("steps at a day in five, half the days, and every day", () => {
    expect(thicknessLevel(0.03)).toBe(1);
    expect(thicknessLevel(0.2)).toBe(1);
    expect(thicknessLevel(0.21)).toBe(2);
    expect(thicknessLevel(0.5)).toBe(2);
    expect(thicknessLevel(0.6)).toBe(3);
    expect(thicknessLevel(0.99)).toBe(3);
    expect(thicknessLevel(1)).toBe(4);
  });
});

// ---------------------------------------------------------------- the words

describe("rowNote — 「学習 N 日 · 正答率 x%」", () => {
  it("says the Study Days and the accuracy over the row's answers", () => {
    expect(rowNote(span("2026-09-01", "2026-09-10", 5, [], 25, 18))).toBe("学習 5 日 · 正答率 72%");
    expect(rowNote(span("2026-09-01", "2026-09-01", 1, [], 3, 0))).toBe("学習 1 日 · 正答率 0%");
  });
});

describe("spanTitle", () => {
  it("names the period and the answers, collapsing a one-day span", () => {
    expect(spanTitle(span("2026-04-01", "2026-04-20", 3, [m("2026-04", 3)], 12))).toBe(
      "2026/04/01 〜 2026/04/20 · 12 回答",
    );
    expect(spanTitle(span("2026-09-03", "2026-09-03", 1, [m("2026-09")], 2))).toBe(
      "2026/09/03 · 2 回答",
    );
  });

  it("adds the 活動月 ratio once the span crosses a month — the gap, in words", () => {
    const s = span("2026-04-01", "2026-09-03", 4, [m("2026-04", 3), m("2026-09", 1)], 12);
    expect(spanTitle(s)).toBe("2026/04/01 〜 2026/09/03 · 12 回答 · 活動 2/6 か月");
  });
});

describe("monthTitle — the tip's month line", () => {
  it("names the month and how many of the days the bar covers in it were studied", () => {
    expect(monthTitle({ month: "2026-01", amount: 3, days: 17 })).toBe(
      "2026/01 · 17 日のうち 3 日",
    );
    expect(monthTitle({ month: "2026-02", amount: 28, days: 28 })).toBe(
      "2026/02 · 28 日のうち 28 日",
    );
  });
});

describe("eraLabel — the row's 時代 in words", () => {
  it("names the months of the first and last Study Day, one month once", () => {
    expect(eraLabel({ firstDay: "2023-04-10", lastDay: "2024-03-31" })).toBe("2023/04 〜 2024/03");
    expect(eraLabel({ firstDay: "2023-09-03", lastDay: "2023-09-03" })).toBe("2023/09");
    expect(eraLabel({ firstDay: "2023-09-03", lastDay: "2023-09-28" })).toBe("2023/09");
  });
});

describe("assembleRows — the fold's rows + ad-hoc deep dives", () => {
  const row = (
    tags: StudyTag[],
    firstDay: string,
    lastDay: string,
    amount: number,
  ): TimelineRow => ({
    tags,
    firstDay,
    lastDay,
    count: amount,
    correct: amount,
    amount,
    months: [],
  });
  const base = [
    row([tag("f")], "2026-01-01", "2026-09-01", 9),
    row([tag("f"), tag("a")], "2026-02-01", "2026-03-01", 4),
  ];
  const adhoc = (key: string, afterKey: string): AdhocEntry => ({
    key,
    afterKey,
    tags: key.split("+").map((id) => tag(id)),
  });
  const found = span("2026-02-10", "2026-02-20", 2);

  it("slots an ad-hoc row right under the row it deepens, chains included", () => {
    const rows = assembleRows(
      base,
      [adhoc("f+a+x", "f+a"), adhoc("f+a+x+y", "f+a+x")],
      () => found,
    );
    expect(rows.map((r) => r.key)).toEqual(["f", "f+a", "f+a+x", "f+a+x+y"]);
    expect(rows[2]).toEqual({
      key: "f+a+x",
      tags: [tag("f"), tag("a"), tag("x")],
      span: found,
      adhoc: true,
    });
    expect(rows[0]?.adhoc).toBeUndefined();
  });

  it("keeps an orphaned deep dive at the end instead of dropping it", () => {
    const rows = assembleRows(base, [adhoc("gone+x", "gone")], () => found);
    expect(rows.map((r) => r.key)).toEqual(["f", "f+a", "gone+x"]);
  });

  it("draws a set nothing carries as an empty row, folded from the tags it was asked for", () => {
    const asked: string[] = [];
    const rows = assembleRows(base, [adhoc("f+z", "f")], (tags) => {
      asked.push(tags.map((t) => t.id).join("+"));
      return null;
    });
    expect(rows[1]).toEqual({ key: "f+z", tags: [tag("f"), tag("z")], span: null, adhoc: true });
    expect(asked).toEqual(["f+z"]);
  });
});
