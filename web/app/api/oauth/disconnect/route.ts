import { json, refuse, signedIn } from "@/server/api";
import { disconnect } from "@/server/mcp/store";

/** Ends one app's connection to the signed-in person, from /key: its tokens stop working at once. */
export const POST = signedIn(async (v, input) => {
  const grant = typeof input.grant === "string" ? input.grant : "";
  if (!(await disconnect(v.personId, grant)))
    return refuse(404, "not_found", "That app isn't connected any more.");
  return json(200, { ok: true });
});
