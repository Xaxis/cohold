import type { DraftData } from "@/lib/draft";
import { json, refuse, signedIn } from "@/server/api";
import { apiViewer } from "@/server/auth/viewer";
import { getDraft, saveDraft } from "@/server/drafts";

/** The draft as stored, for the builder to see founders who joined since it loaded. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const v = await apiViewer(req);
  if (v instanceof Response) return v;
  const { id } = await ctx.params;
  const d = await getDraft(id, v);
  if (!d) return refuse(404, "not_found", "No such draft.");
  return json(200, { ok: true, status: d.status, data: d.data });
}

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
