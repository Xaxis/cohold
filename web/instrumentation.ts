/**
 * A server error the app didn't handle reaches the owner's operations console (web/server/ops.ts)
 * as an "error" event: its name, message and route, never a request's body, cookies or headers.
 */
import type { Instrumentation } from "next";

export const onRequestError: Instrumentation.onRequestError = async (err, _request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { pushEvents } = await import("./server/ops");
  const e = err instanceof Error ? err : new Error(String(err));
  await pushEvents([
    {
      type: "error",
      summary: `${e.name}: ${e.message}`.slice(0, 200),
      props: { route: context.routePath, kind: context.routeType },
    },
  ]);
};
