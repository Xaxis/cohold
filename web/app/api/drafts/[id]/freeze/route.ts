import { json, signedIn } from "@/server/api";
import { freezeDraft } from "@/server/drafts";

export function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return signedIn(async (v) => {
    const { id } = await ctx.params;
    return json(200, { record: await freezeDraft(id, v) });
  })(req);
}
