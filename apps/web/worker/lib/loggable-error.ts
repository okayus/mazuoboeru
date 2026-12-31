import { DrizzleQueryError } from "drizzle-orm";

// `e` itself or, if it repeats values that must not be logged (docs/security.md
// 「プライバシー」), a copy without them. When a query fails, drizzle throws an error that
// repeats the values bound to the SQL (session hashes, e-mail addresses, answers) in
// `message`, `stack` and `params`. The copy keeps the name, the call frames and a message
// without those values, and nothing else. It has no `cause`, which workerd does not pass on
// to Workers Logs anyway; the message says it instead.
export function loggableError(e: Error): Error {
  // A copy may lack the call frames (see callFrames), so one is made only when needed.
  if (!repeatsValues(e)) return e;
  const copy = new Error(messageOf(e));
  copy.name = e.name;
  copy.stack = `${copy}${callFrames(e)}`;
  return copy;
}

function repeatsValues(e: Error): boolean {
  return withoutValues(e) !== e.message || (e.cause instanceof Error && repeatsValues(e.cause));
}

// The message of `e` without the values in it. D1's client quotes a value of a type that it
// cannot store, and the whole answer if that is not JSON: a short reason, or rows that were
// cut off. SQLite quotes values too, for example a bad JSON path or a column name in an FTS5
// query; no SQL here takes either from a value.
function withoutValues(e: Error): string {
  if (e instanceof DrizzleQueryError) return `Failed query: ${e.query}`;
  return e.message
    .replace(/ not supported for value '.*$/s, " not supported")
    .replace(/( as JSON, got: [^[{]*[[{]).*$/s, "$1…");
}

// What `e` and its causes say, the root cause first.
function messageOf(e: Error): string {
  const own = withoutValues(e);
  if (!(e.cause instanceof Error)) return own;
  const reason = messageOf(e.cause);
  // D1's own errors already repeat what their cause says.
  return own.includes(reason) ? own : `${reason} (${own})`;
}

// In workerd, `stack` starts with the message that the error was created with. If that is not
// the current message (zod assigns it later), there is no telling where the frames start, so
// they are left out.
function callFrames({ stack = "", message }: Error): string {
  const at = stack.indexOf(message);
  const end = at < 0 ? -1 : stack.indexOf("\n", at + message.length);
  return end < 0 ? "" : stack.slice(end);
}
