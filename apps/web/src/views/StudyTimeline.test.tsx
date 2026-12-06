import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { StudyTag } from "../lib/study";
import type { ChartRow, MonthAmount, Span } from "../lib/study-timeline";
import { TimelineChart } from "./StudyTimeline";

// The chart is pure output of props, so the geometry and structure a browser would be
// eyeballed for are asserted on the static markup; the layout math is locked in
// lib/study-timeline.test.ts.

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

const render = (
  rows: ChartRow[],
  today: string,
  deepDive?: Parameters<typeof TimelineChart>[0]["deepDive"],
) =>
  renderToStaticMarkup(
    <TimelineChart rows={rows} today={today} onTagTap={() => {}} deepDive={deepDive} />,
  );

describe("TimelineChart markup", () => {
  it("draws each row's bar at its day-scaled position, as thick as its Study Days, centred on the track", () => {
    const html = render(
      [
        chartRow("a", span("2026-09-01", "2026-09-05", 5, [], 25, 18)),
        chartRow("b", span("2026-09-06", "2026-09-06", 1)),
      ],
      "2026-09-10",
    );
    // 5 days is 6px and 1 day 4px, both centred on the track at BAR_CY 18: y 15 and 16.
    expect(html).toContain('class="tl-span" x="0%" y="15" width="50%" height="6" rx="4"');
    expect(html).toContain('class="tl-span" x="50%" y="16" width="10%" height="4" rx="4"');
    expect(html).toContain('class="tl-track" x1="0" x2="100%" y1="18" y2="18"');
    // The 時代 in words under each row's chips — both rows sit in one month.
    expect(html.match(/<span class="tl-era">2026\/09<\/span>/g)).toHaveLength(2);
    // The axis opens on 9/1 (the edge label absorbs that boundary) and no other boundary
    // falls within ten days: no gridline — the edge is the edge.
    expect(html).toContain(">2026年9月</text>");
    expect(html).not.toContain('class="tl-gridline"');
    // The drawing is decorative; the hit target over the era carries the period, the
    // answers and the numbers for assistive tech …
    expect(html).toContain('<svg class="tl-bar" aria-hidden="true">');
    expect(html).toContain(
      'aria-label="2026/09/01 〜 2026/09/05 · 25 回答 · 学習 5 日 · 正答率 72%"',
    );
    expect(html).toContain('aria-label="2026/09/06 · 1 回答 · 学習 1 日 · 正答率 100%"');
    // … and opens the row's tip, a popover it targets by id and by interest (React writes
    // popoverTarget in camel case; HTML attributes are case-blind).
    const hit = html.match(
      /<button type="button" class="tl-hit" style="inset-inline-start:0%;inline-size:50%" popoverTarget="([^"]+)" interestfor="([^"]+)"/,
    );
    expect(hit?.[1]).toBeDefined();
    expect(hit?.[2]).toBe(hit?.[1]);
    // The row's own anchor name, handed to the button and the tip through the lane (a
    // shared name would anchor every tip to the last row): the row's id, made an ident.
    const lane = html.match(/<span class="tl-lane" style="--tl-anchor:--tl-([^"]+)">/);
    expect(lane?.[1]).toBe(hit?.[1]?.slice(0, -1).replace(/[^\w-]/g, "-"));
    expect(html).toContain(
      `<div id="${hit?.[1]}" popover="auto" class="tl-tip"><strong>学習 5 日 · 正答率 72%</strong><span>2026/09/01 〜 2026/09/05 · 25 回答</span></div>`,
    );
    // The legend, in the heatmap's swatches.
    expect(html).toContain('<div class="tl-legend" aria-hidden="true">');
    expect(html.match(/<i class="l[1-4]"><\/i>/g)).toHaveLength(4);
  });

  it("stands each row's accuracy beside its bar, under one column name", () => {
    const html = render(
      [
        chartRow("a", span("2026-09-01", "2026-09-05", 5, [], 25, 18)),
        chartRow("b", span("2026-09-06", "2026-09-06", 1)),
      ],
      "2026-09-10",
    );
    expect(html.match(/class="tl-acc-head"/g)).toHaveLength(1);
    expect(html).toContain('<span class="tl-acc-head" aria-hidden="true">正答率</span>');
    expect(html).toContain('<span class="tl-acc" aria-hidden="true">72%</span>');
    expect(html).toContain('<span class="tl-acc" aria-hidden="true">100%</span>');
  });

  it("paints only the 活動月 as segments, each on its step of green, clipped to the era bar", () => {
    const html = render(
      [chartRow("a", span("2026-01-15", "2026-03-10", 5, [m("2026-01", 3), m("2026-03", 2)]))],
      "2026-03-31",
    );
    // The axis opens on the row's first day (chartDomain): 76 days to today. The era
    // underlay, first Study Day to last (55 days), 6px for its 5 days …
    expect(html).toContain('class="tl-span" x="0%" y="15" width="72.368%" height="6" rx="4"');
    // … and one segment per active month — none for dormant February — on the step of its
    // own share: 3 days in 17 and 2 in 10 are both たまに.
    expect(html.match(/class="tl-month l\d"/g)).toHaveLength(2);
    expect(html).toContain('class="tl-month l1" x="0%" y="15" width="22.368%" height="6"');
    expect(html).toContain('class="tl-month l1" x="59.211%" y="15" width="13.158%" height="6"');
    // The axis (nominal 320px) opens on 2026年1月 and labels 2月 and 3月; each labelled tick
    // runs down the row as a hairline at its label's x, and the row's 時代 is written under
    // its chip.
    expect(html).toContain('<text x="22.368%" y="10">2月</text>');
    expect(html).toContain('class="tl-gridline" x1="22.368%" x2="22.368%" y1="0" y2="100%"');
    expect(html).toContain('class="tl-gridline" x1="59.211%" x2="59.211%" y1="0" y2="100%"');
    expect(html).toContain('<span class="tl-era">2026/01 〜 2026/03</span>');
    // The segments sit in a group cut to the era's rounded outline, per bar.
    const clipId = html.match(/<clipPath id="([^"]+)"/)?.[1];
    expect(clipId).toBeDefined();
    expect(html).toContain(`clip-path="url(#${clipId})"`);
    // What a screen reader hears of the gap, and the tip's two lines (the month line waits
    // for a pointer).
    expect(html).toContain(
      'aria-label="2026/01/15 〜 2026/03/10 · 5 回答 · 活動 2/3 か月 · 学習 5 日 · 正答率 100%"',
    );
    expect(html).toContain(
      "<strong>学習 5 日 · 正答率 100%</strong><span>2026/01/15 〜 2026/03/10 · 5 回答 · 活動 2/3 か月</span></div>",
    );
  });

  it("darkens a segment with its month's share of days studied", () => {
    const html = render(
      [
        chartRow(
          "a",
          span("2026-01-01", "2026-03-31", 57, [
            m("2026-01", 9),
            m("2026-02", 17),
            m("2026-03", 31),
          ]),
        ),
      ],
      "2026-03-31",
    );
    // 9 days of 31 in January, 17 of 28 in February, every day in March.
    expect(html).toContain('class="tl-month l2" x="0%"');
    expect(html).toContain('class="tl-month l3" x="34.444%"');
    expect(html).toContain('class="tl-month l4" x="65.556%"');
  });

  it("keeps the rows in the order given — the fold owns 開始日順", () => {
    const html = render(
      [
        chartRow("later", span("2026-05-01", "2026-06-01", 2)),
        chartRow("earlier", span("2026-01-01", "2026-02-01", 2)),
      ],
      "2026-09-10",
    );
    expect(html.indexOf(">later<")).toBeLessThan(html.indexOf(">earlier<"));
  });

  it("renders every tag as a tappable chip and labels the axis with 今日", () => {
    const html = render(
      [
        {
          key: "f+a",
          tags: [tag("f", "並行処理"), tag("a", "Go")],
          span: span("2026-01-01", "2026-03-01", 6),
        },
      ],
      "2026-09-10",
    );
    expect(html).toContain('<button type="button" class="tag tl-chip">並行処理</button>');
    expect(html).toContain('<button type="button" class="tag tl-chip">Go</button>');
    expect(html).toContain(">今日</text>");
    // The edge wears the year and month the axis opens on (absorbing that January's own
    // label), later months their 月 — 2月 sits in the edge's room.
    expect(html).toContain(">2026年1月</text>");
    expect(html).not.toContain(">2026年</text>");
    expect(html).not.toContain(">2月</text>");
    expect(html).toContain(">3月</text>");
  });

  it("lays the axis out for the nominal width until the browser measures it", () => {
    // Static markup never runs layout: 320px is assumed, on which every year of this domain
    // fits except 2021 (inside the edge label's room) and 2026 (it would run into 今日).
    const html = render([chartRow("a", span("2020-01-15", "2020-02-01", 2))], "2026-09-10");
    expect(html).toContain(">2020年1月</text>");
    expect(html).not.toContain(">2021年</text>");
    expect(html).toContain(">2022年</text>");
    expect(html).toContain(">2025年</text>");
    expect(html).not.toContain(">2026年</text>");
  });

  it("shows an empty AND row as 重なる回答なし, bar-less, tip-less and without an accuracy", () => {
    const html = render(
      [chartRow("a", span("2026-09-01", "2026-09-02", 2)), { ...chartRow("b", null), adhoc: true }],
      "2026-09-10",
    );
    expect(html).toContain("重なる回答なし");
    expect(html.match(/class="tl-span"/g)).toHaveLength(1);
    expect(html.match(/class="tl-tip"/g)).toHaveLength(1);
    expect(html.match(/class="tl-era"/g)).toHaveLength(1);
    expect(html.match(/class="tl-acc"/g)).toHaveLength(1);
    expect(html).toContain('<li class="tl-row adhoc">');
  });

  it("offers the deep-dive controls only when focus mode passes them", () => {
    const rows = [chartRow("f", span("2026-09-01", "2026-09-02", 2))];
    expect(render(rows, "2026-09-10")).not.toContain("タグを足して深掘り");
    const html = render(rows, "2026-09-10", {
      options: [tag("x", "Hono")],
      openFor: null,
      error: null,
      onToggle: () => {},
      onPick: () => {},
      onRemove: () => {},
    });
    expect(html).toContain('aria-label="f にタグを足して深掘り"');
    expect(html).toContain('<option value="Hono">');
    // The × belongs to ad-hoc rows only; a row of the fold cannot be removed.
    expect(html).not.toContain("の行を消す");
  });

  it("opens the picker in the row it was asked for, with its error", () => {
    const html = render([chartRow("f", span("2026-09-01", "2026-09-02", 2))], "2026-09-10", {
      options: [tag("x", "Hono")],
      openFor: "f",
      error: "そのタグはもうこの行にあります。",
      onToggle: () => {},
      onPick: () => {},
      onRemove: () => {},
    });
    expect(html).toContain('<form class="tl-picker">');
    expect(html).toContain('aria-label="f に足すタグ"');
    expect(html).toContain(
      '<span role="alert" class="tl-pick-error">そのタグはもうこの行にあります。</span>',
    );
    // The ＋ gives way to the form while it is open.
    expect(html).not.toContain("タグを足して深掘り");
  });
});
