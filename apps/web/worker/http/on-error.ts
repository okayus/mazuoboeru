import type { ErrorHandler } from "hono";
import { loggableError } from "../lib/loggable-error";
import type { Env } from "../types";

// Hono's default error handler, except that the default logs the error as it is. The
// responses are the same.
export const onError: ErrorHandler<Env> = (err, c) => {
  if ("getResponse" in err) {
    const res = err.getResponse();
    return c.newResponse(res.body, res);
  }
  console.error(loggableError(err));
  return c.text("Internal Server Error", 500);
};
