/** Small helpers shared by the JSON routes. */
import "server-only";
import { json, readBody, refuse } from "./auth/flow";
import { apiViewer, type Viewer } from "./auth/viewer";
import { RecordError } from "./register/store";

export { json, readBody, refuse };

/** Runs a signed-in JSON handler; RecordErrors become their status and message. */
export function signedIn(
  fn: (v: Viewer, input: Record<string, unknown>, req: Request) => Promise<Response>,
  max = 16_384,
) {
  return async (req: Request): Promise<Response> => {
    const v = await apiViewer(req);
    if (v instanceof Response) return v;
    const input = await readBody(req, max);
    if (input instanceof Response) return input;
    try {
      return await fn(v, input, req);
    } catch (e) {
      if (e instanceof RecordError) return refuse(e.status, "refused", e.message);
      console.error(e);
      return refuse(500, "failed", "Something went wrong on our side.");
    }
  };
}
