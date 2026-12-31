import { inspect } from "node:util";
import { DrizzleQueryError } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { loggableError } from "./loggable-error";

const EMAIL = "hanako@example.test";
const SQL = 'select * from "user" where "user"."email" = ?';

// A user can type anything, a line that looks like a call frame included.
const failedQuery = () =>
  new DrizzleQueryError(
    SQL,
    [`x\n    at ${EMAIL}`],
    new Error("D1_ERROR: no such table: user: SQLITE_ERROR", {
      cause: new Error("no such table: user: SQLITE_ERROR"),
    }),
  );

// All that a console can print of an error: hidden properties and causes included.
const printed = (e: Error) => inspect(e, { showHidden: true, depth: Infinity });

describe("loggableError", () => {
  it("keeps the SQL, what D1 said and the call frames of a failed query, not the values", () => {
    const e = failedQuery();
    expect(printed(e)).toContain(EMAIL);

    const safe = loggableError(e);

    expect(printed(safe)).not.toContain(EMAIL);
    expect(safe.message).toBe(`D1_ERROR: no such table: user: SQLITE_ERROR (Failed query: ${SQL})`);
    expect(safe.stack).toMatch(/\n {4}at .*loggable-error\.test\.ts/);
  });

  it("does so when the failed query is the cause of another error", () => {
    const safe = loggableError(new TypeError("could not save", { cause: failedQuery() }));
    expect(printed(safe)).not.toContain(EMAIL);
    expect(String(safe)).toMatch(
      /^TypeError: D1_ERROR: no such table.*Failed query.*could not save/,
    );
  });

  it("drops the value that D1 quotes when it cannot store the type", () => {
    const said = `Type 'object' not supported for value 'x\n${EMAIL}'`;
    const safe = loggableError(new Error(`D1_TYPE_ERROR: ${said}`, { cause: new Error(said) }));
    expect(printed(safe)).not.toContain(EMAIL);
    expect(safe.message).toBe("D1_TYPE_ERROR: Type 'object' not supported");
  });

  it("drops the rows of an answer that D1's client cannot parse, but keeps a short reason", () => {
    const unparsable = (body: string) => {
      const said = `Failed to parse body as JSON, got: ${body}`;
      return new Error(`D1_ERROR: ${said}`, { cause: new Error(said) });
    };
    const cutOff = unparsable(`[{"results":{"columns":["email"],\n"rows":[["${EMAIL}"`);

    const safe = loggableError(new DrizzleQueryError(SQL, [], cutOff));
    expect(printed(safe)).not.toContain(EMAIL);
    expect(safe.message).toBe(
      `D1_ERROR: Failed to parse body as JSON, got: [… (Failed query: ${SQL})`,
    );
    // A batch fails with D1's error, not with one of drizzle's.
    expect(printed(loggableError(cutOff))).not.toContain(EMAIL);

    const refused = new DrizzleQueryError(SQL, [], unparsable("error code: 1031"));
    expect(loggableError(refused).message).toContain("got: error code: 1031 (Failed query: ");
  });

  it("drops the stack when it does not contain the current message", () => {
    const e = failedQuery();
    expect(e.stack).toContain(EMAIL);
    e.message = "changed later";
    expect(printed(loggableError(e))).not.toContain(EMAIL);
  });

  // A copy could lose the call frames, but only in workerd, where this test does not run.
  it.each([
    new RangeError("Invalid time value"),
    new Error("D1_ERROR: no such table: user", { cause: new Error("no such table: user") }),
  ])("returns %o itself, because it repeats no values", (e) => {
    expect(loggableError(e)).toBe(e);
  });
});
