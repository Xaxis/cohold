import { bundleOf } from "@/server/register/store";
import { findVenture } from "@/server/ventures";

/** Everything needed to verify this venture without trusting Cohold. */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const v = await findVenture(slug);
  if (!v) return Response.json({ error: "no such venture" }, { status: 404 });
  const bundle = await bundleOf(v.id);
  if (!bundle) return Response.json({ error: "no such venture" }, { status: 404 });
  return new Response(JSON.stringify(bundle, null, 1), {
    headers: {
      "content-type": "application/json",
      "content-disposition": `inline; filename="${v.slug}.cohold.json"`,
    },
  });
}
