import { describe, expect, it } from "vitest";
import {
  addDays,
  countDays,
  dayIndex,
  dayOfIndex,
  daysLabel,
  monthFirstDay,
  monthIndex,
  monthLastDay,
  slashDay,
  slashMonth,
  weekdayOf,
} from "./day-key";

describe("day keys — civil math on the UTC carrier", () => {
  it("round-trips a key through its index", () => {
    expect(dayOfIndex(dayIndex("2026-09-03"))).toBe("2026-09-03");
    expect(dayIndex("1970-01-02")).toBe(1);
  });

  it("steps days across month, year and leap boundaries", () => {
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2026-09-03", 0)).toBe("2026-09-03");
  });

  it("reads the weekday, 0 = Sunday", () => {
    expect(weekdayOf("2026-08-30")).toBe(0);
    expect(weekdayOf("2026-09-02")).toBe(3);
    expect(weekdayOf("2026-09-05")).toBe(6);
  });

  it("counts days with both ends in", () => {
    expect(countDays("2026-09-01", "2026-09-10")).toBe(10);
    expect(countDays("2026-09-03", "2026-09-03")).toBe(1);
    expect(countDays("2025-12-31", "2026-01-01")).toBe(2);
  });

  it("measures months across a year and names a month's ends", () => {
    expect(monthIndex("2026-01-15") - monthIndex("2025-11-20")).toBe(2);
    expect(monthIndex("2026-03")).toBe(monthIndex("2026-03-31"));
    expect(monthFirstDay("2026-02")).toBe("2026-02-01");
    expect(monthLastDay("2026-02")).toBe("2026-02-28");
    expect(monthLastDay("2024-02")).toBe("2024-02-29");
    expect(monthLastDay("2026-12")).toBe("2026-12-31");
  });

  it("spells days and months with slashes", () => {
    expect(slashDay("2026-09-03")).toBe("2026/09/03");
    expect(slashMonth("2026-09-03")).toBe("2026/09");
    expect(slashMonth("2026-09")).toBe("2026/09");
    expect(daysLabel("2026-09-03", "2026-09-03")).toBe("2026/09/03");
    expect(daysLabel("2026-03-01", "2026-04-20")).toBe("2026/03/01 〜 2026/04/20");
  });
});
