import { json, refuse, signedIn } from "@/server/api";
import { markReceived } from "@/server/backing";
import { founderVenture } from "@/server/backing-api";

/** A seated founder confirms a gift that the provider could not prove. */
export function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return signedIn(async (v, input) => {
    const { id } = await ctx.params;
    const venture = await founderVenture(String(input.venture ?? ""), v);
    if (venture instanceof Response) return venture;
    if (!(await markReceived(id, venture.id)))
      return refuse(404, "not_found", "No unconfirmed gift with that id.");
    return json(200, { ok: true });
  })(req);
}
