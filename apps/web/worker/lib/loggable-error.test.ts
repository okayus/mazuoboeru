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

  it("drops the stack when it does not contain the current message", () => {
    const e = failedQuery();
    expect(e.stack).toContain(EMAIL);
    e.message = "changed later";
    expect(printed(loggableError(e))).not.toContain(EMAIL);
  });

  it("gives any other error the same name, message and stack", () => {
    const e = new RangeError("Invalid time value");
    const { name, message, stack } = loggableError(e);
    expect({ name, message, stack }).toEqual({
      name: "RangeError",
      message: e.message,
      stack: e.stack,
    });
  });

  it("keeps the call frames of an error without a message", () => {
    expect(loggableError(new Error()).stack).toMatch(/^Error\n {4}at /);
  });
});
