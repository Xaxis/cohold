import type { DraftData } from "@/lib/draft";
import { json, refuse, signedIn } from "@/server/api";
import { saveDraft } from "@/server/drafts";

export function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return signedIn(async (v, input) => {
    const { id } = await ctx.params;
    const data = input.data as DraftData | undefined;
    if (!data || typeof data !== "object" || !Array.isArray(data.founders) || !data.charter)
      return refuse(400, "bad_request", "That isn't a draft.");
    const d = await saveDraft(id, v, data);
    return json(200, { ok: true, status: d.status, data: d.data });
  }, 80_000)(req);
}
