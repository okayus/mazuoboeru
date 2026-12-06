// Civil-day math on the server's JST day keys ("YYYY-MM-DD"), browser side. The server owns the
// zone — every "day" is a JST calendar day (worker/domain/jst-day.ts) — and hands days over as
// keys; here they are only compared, stepped and spelled. A key rides a UTC timestamp as its
// carrier: UTC days are all exactly 24 h, so nothing in this file reads a clock or a time zone.
// Keys order as strings (4-digit years), so `<` on two keys is the calendar order.

const MS_PER_DAY = 86_400_000;

/** Days since the epoch of a day key. */
export const dayIndex = (day: string): number =>
  Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / MS_PER_DAY;

/** The day key of a day index — the inverse of `dayIndex`. */
export const dayOfIndex = (index: number): string =>
  new Date(index * MS_PER_DAY).toISOString().slice(0, 10);

export const addDays = (day: string, delta: number): string => dayOfIndex(dayIndex(day) + delta);

/** Weekday of a day key, 0 = Sunday. */
export const weekdayOf = (day: string): number => new Date(dayIndex(day) * MS_PER_DAY).getUTCDay();

/** How many days `first`..`last` holds, both ends counted. */
export const countDays = (first: string, last: string): number =>
  dayIndex(last) - dayIndex(first) + 1;

/** Months since year 0 of a day key or a `YYYY-MM` month — "how many months does a span cross". */
export const monthIndex = (key: string): number => +key.slice(0, 4) * 12 + (+key.slice(5, 7) - 1);

export const monthFirstDay = (month: string): string => `${month}-01`;

/** Last day of a `YYYY-MM` month: day 0 of the next month, by `Date.UTC`'s rollover. */
export const monthLastDay = (month: string): string => {
  const last = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
};

/** `YYYY-MM-DD` → `YYYY/MM/DD`. */
export const slashDay = (day: string): string => day.replaceAll("-", "/");

/** A day or a `YYYY-MM` month → `YYYY/MM`. */
export const slashMonth = (key: string): string => slashDay(key.slice(0, 7));

/** 「2026/03/01」 for one day, 「2026/03/01 〜 2026/04/20」 for a range. */
export const daysLabel = (first: string, last: string): string =>
  first === last ? slashDay(first) : `${slashDay(first)} 〜 ${slashDay(last)}`;
