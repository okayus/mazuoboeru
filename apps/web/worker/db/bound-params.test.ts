import { describe, expect, it } from "vitest";
import { chunk, idChunks, rowChunks, selectByIds } from "./bound-params";

const ids = (n: number): string[] => Array.from({ length: n }, (_, i) => `id-${i}`);

// A statement that binds `fixed` parameters besides its id list, like
// `where user_id = ? and question_id in (...)` binds one.
const listStatement =
  (fixed: number) =>
  (part: string[]): { toSQL(): { params: unknown[] } } => ({
    toSQL: () => ({ params: [...Array.from({ length: fixed }, () => "fixed"), ...part] }),
  });

// A multi-row INSERT whose rows bind `perRow` parameters each.
type NumberedRow = { n: number };
const numbered = (count: number): NumberedRow[] => Array.from({ length: count }, (_, n) => ({ n }));
const insertStatement =
  (perRow: number) =>
  (rows: NumberedRow[]): { toSQL(): { params: unknown[] } } => ({
    toSQL: () => ({ params: rows.flatMap((r) => Array.from({ length: perRow }, () => r.n)) }),
  });

describe("chunk", () => {
  it("splits into fixed-size groups, preserving order and elements", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
  it("returns [] for an empty array", () => {
    expect(chunk([], 3)).toEqual([]);
  });
});

describe("idChunks", () => {
  it("fills each statement to the cap when the list is its only parameters", () => {
    const parts = idChunks(ids(250), listStatement(0));
    expect(parts.map((p) => p.length)).toEqual([100, 100, 50]);
    expect(parts.flat()).toEqual(ids(250));
  });

  it("leaves room for what the statement binds besides the list", () => {
    // Measured in the local D1 on 2026-11-28: next to a bound user id, 99 ids pass and 100 fail.
    expect(idChunks(ids(99), listStatement(1)).map((p) => p.length)).toEqual([99]);
    expect(idChunks(ids(100), listStatement(1)).map((p) => p.length)).toEqual([99, 1]);
    expect(idChunks(ids(250), listStatement(3)).map((p) => p.length)).toEqual([97, 97, 56]);
  });

  it("never builds a statement over the cap", () => {
    for (const fixed of [0, 1, 2, 50, 99]) {
      const build = listStatement(fixed);
      for (const part of idChunks(ids(1000), build)) {
        expect(build(part).toSQL().params.length).toBeLessThanOrEqual(100);
      }
    }
  });

  it("drops duplicate ids, keeping first-seen order", () => {
    expect(idChunks(["a", "b", "a", "c", "b"], listStatement(0))).toEqual([["a", "b", "c"]]);
  });

  it("returns [] for no ids without building a statement", () => {
    const build = (): never => {
      throw new Error("built a statement for an empty id list");
    };
    expect(idChunks([], build)).toEqual([]);
  });

  it("throws when the statement alone uses up the cap", () => {
    expect(() => idChunks(ids(3), listStatement(100))).toThrow(/no room for an id list/);
  });
});

describe("rowChunks", () => {
  it("fits as many rows as the cap divided by what one row binds", () => {
    const rows = numbered(30);
    // 4 per row (a tag row) → 25 rows; 8 per row (a question row) → 12; 5 (a choice row) → 20.
    expect(rowChunks(rows, insertStatement(4)).map((p) => p.length)).toEqual([25, 5]);
    expect(rowChunks(rows, insertStatement(8)).map((p) => p.length)).toEqual([12, 12, 6]);
    expect(rowChunks(rows, insertStatement(5)).map((p) => p.length)).toEqual([20, 10]);
    expect(rowChunks(rows, insertStatement(4)).flat()).toEqual(rows);
  });

  it("never builds a statement over the cap", () => {
    const rows = numbered(2000);
    for (const perRow of [1, 2, 3, 7, 33, 51, 100]) {
      const build = insertStatement(perRow);
      for (const part of rowChunks(rows, build)) {
        expect(build(part).toSQL().params.length).toBeLessThanOrEqual(100);
      }
    }
  });

  it("sizes the parts for the row shape that binds the most", () => {
    // Like drizzle: a set column (null included) is a parameter, an undefined one a literal.
    type TagRow = { id: string; name: string | null; note?: string | undefined };
    const build = (part: TagRow[]): { toSQL(): { params: unknown[] } } => ({
      toSQL: () => ({
        params: part.flatMap((row) => Object.values(row).filter((v) => v !== undefined)),
      }),
    });
    // The first row binds 2, the rest 3: measuring the first alone would allow 50 rows
    // (150 parameters) in one statement.
    const rows: TagRow[] = [
      { id: "a", name: null, note: undefined },
      ...Array.from({ length: 80 }, (_, i) => ({ id: `r${i}`, name: null, note: "n" })),
    ];
    const parts = rowChunks(rows, build);
    expect(parts.map((p) => p.length)).toEqual([33, 33, 15]);
    for (const part of parts) expect(build(part).toSQL().params.length).toBeLessThanOrEqual(100);
    expect(parts.flat()).toEqual(rows);
  });

  it("returns [] for no rows without building a statement", () => {
    const build = (): never => {
      throw new Error("built a statement for no rows");
    };
    expect(rowChunks([], build)).toEqual([]);
  });

  it("throws when a single row cannot fit", () => {
    expect(() => rowChunks(numbered(1), insertStatement(101))).toThrow(/more than a statement may/);
  });
});

describe("selectByIds", () => {
  // A statement that "returns" one row per id it was asked for. A real Promise with
  // toSQL attached, which is what a drizzle select looks like to the helper.
  const run = (seen: string[][], fixed: number) => (part: string[]) => {
    seen.push(part);
    return Object.assign(Promise.resolve(part.map((id) => ({ id }))), listStatement(fixed)(part));
  };

  it("runs one statement per part and concatenates the rows in id order", async () => {
    const seen: string[][] = [];
    const rows = await selectByIds(ids(250), run(seen, 1));
    expect(rows.map((r) => r.id)).toEqual(ids(250));
    // The first call is the one-id measurement; then one statement per part.
    expect(seen.map((p) => p.length)).toEqual([1, 99, 99, 52]);
  });

  it("returns [] for no ids without running anything", async () => {
    const seen: string[][] = [];
    expect(await selectByIds([], run(seen, 0))).toEqual([]);
    expect(seen).toEqual([]);
  });
});
