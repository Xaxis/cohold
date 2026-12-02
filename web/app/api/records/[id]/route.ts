import { getRecord } from "@/server/register/store";

/** A record's body and signatures: public, like everything in the register. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const r = /^[0-9a-f]{64}$/.test(id) ? await getRecord(id) : undefined;
  if (!r) return Response.json({ error: "no such record" }, { status: 404 });
  return Response.json({
    id: r.id,
    venture: r.venture,
    body: r.body,
    bytes: r.text,
    published: r.published_at !== null,
    stamps: r.stamps.map((s) => s.envelope),
  });
}
