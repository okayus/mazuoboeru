import { DrizzleQueryError } from "drizzle-orm";

// A copy of `e` that may be logged (docs/security.md「プライバシー」). When a query fails,
// drizzle throws an error that repeats the values bound to the SQL (session hashes, e-mail
// addresses, answers) in `message`, `stack` and `params`. The copy keeps the name, the call
// frames and a message without those values, and nothing else. It has no `cause`, which
// workerd does not pass on to Workers Logs anyway; the message says it instead.
export function loggableError(e: Error): Error {
  const copy = new Error(messageOf(e));
  copy.name = e.name;
  copy.stack = `${copy}${callFrames(e)}`;
  return copy;
}

// What `e` and its causes say, the root cause first.
function messageOf(e: Error): string {
  const own =
    e instanceof DrizzleQueryError
      ? `Failed query: ${e.query}`
      : // The one D1 message known to quote a bound value: about a type that it cannot store.
        e.message.replace(/ not supported for value '.*$/s, " not supported");
  if (!(e.cause instanceof Error)) return own;
  const reason = messageOf(e.cause);
  // D1's own errors already repeat what their cause says.
  return own.includes(reason) ? own : `${reason} (${own})`;
}

// V8 starts `stack` with the message that the error was created with. If that is not the
// current message, there is no telling where the frames start, so they are left out.
function callFrames({ stack = "", message }: Error): string {
  const at = stack.indexOf(message);
  const end = at < 0 ? -1 : stack.indexOf("\n", at + message.length);
  return end < 0 ? "" : stack.slice(end);
}
