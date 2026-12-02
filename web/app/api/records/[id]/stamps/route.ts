import { json, signedIn } from "@/server/api";
import { onFormed } from "@/server/drafts";
import { addStamp } from "@/server/register/store";

/** Adds one signature (an OC Stamp envelope) to a record. */
export function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return signedIn(async (v, input) => {
    const { id } = await ctx.params;
    const { record, published } = await addStamp(id, input.envelope, v.personId);
    let slug: string | null = null;
    if (published && record.body.type === "formation") slug = await onFormed(record.id);
    return json(200, { ok: true, published, slug });
  })(req);
}
