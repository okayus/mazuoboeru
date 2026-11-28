// D1 rejects a statement that binds more than 100 parameters ("Maximum bound parameters
// per query", https://developers.cloudflare.com/d1/platform/limits/). The limit is per
// statement — a batch may bind more in total — and the local D1 of wrangler 3 enforces
// it too. Nothing catches the rejection, so the route answers a bare 500.
//
// Two statement shapes grow with the data and need splitting: a filter on an id list
// (one parameter per id) and a multi-row INSERT (one per column per row). The helpers
// below size the parts from the statement itself, not from a count kept beside the
// query: drizzle binds every literal (eq(col, "active"), .limit(n), a SET value, a
// column default), so such a count goes stale when the query changes.
export const D1_MAX_BOUND_PARAMS = 100;

// Split rows into fixed-size, order-preserving chunks. chunk([], n) === [].
export function chunk<T>(rows: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

// All the helpers need from a drizzle statement: its bound parameters, without running it.
type Built = { toSQL(): { params: unknown[] } };

// Split an id list so that every statement `build` makes from one part fits the cap.
// A part holds what the cap leaves after the parameters the statement binds besides
// the list, measured on a one-id statement. Duplicate ids are dropped: IN ignores them
// and each would still cost a parameter.
export function idChunks<Id>(ids: readonly Id[], build: (part: Id[]) => Built): Id[][] {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return [];
  const besidesIds = build(unique.slice(0, 1)).toSQL().params.length - 1;
  const perStatement = D1_MAX_BOUND_PARAMS - besidesIds;
  if (perStatement < 1) {
    throw new Error(`a statement binding ${besidesIds} parameters has no room for an id list`);
  }
  return chunk(unique, perStatement);
}

// Split the rows of a multi-row INSERT so that every statement fits the cap. drizzle
// binds a parameter for a column a row sets (null included) and writes a literal for
// one it leaves undefined, so rows that set different columns bind different counts.
// One row of each such shape is measured, and the parts are sized for the largest.
export function rowChunks<Row extends object>(
  rows: readonly Row[],
  build: (part: Row[]) => Built,
): Row[][] {
  const shapes = new Map<string, Row>();
  for (const row of rows) {
    const shape = Object.entries(row)
      .filter(([, value]) => value !== undefined)
      .map(([column]) => column)
      .sort()
      .join();
    if (!shapes.has(shape)) shapes.set(shape, row);
  }
  if (shapes.size === 0) return [];
  const perRow = Math.max(...[...shapes.values()].map((row) => build([row]).toSQL().params.length));
  if (perRow > D1_MAX_BOUND_PARAMS) {
    throw new Error(`one row binds ${perRow} parameters, more than a statement may`);
  }
  return chunk(rows, Math.floor(D1_MAX_BOUND_PARAMS / Math.max(perRow, 1)));
}

// Run a SELECT that filters by an id list of any length: one statement per part
// (idChunks), rows concatenated in part order. The parts are separate queries, not one
// d.batch(): drizzle-orm 0.45 rebuilds a batched D1 row from its object keys, so two
// selected columns with the same name ("quiz"."id" and "question"."id" in a join)
// collapse into one and the row maps to the wrong fields. Unlike a batch, each part
// counts toward D1's queries per Worker invocation (50 on Workers Free).
export async function selectByIds<Id, Row>(
  ids: readonly Id[],
  build: (part: Id[]) => Built & PromiseLike<Row[]>,
): Promise<Row[]> {
  const parts = await Promise.all(idChunks(ids, build).map((part) => build(part)));
  return parts.flat();
}
