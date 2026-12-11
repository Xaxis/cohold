import { badgeSvg } from "@/lib/badge";
import { ventureView } from "@/server/register/store";
import { findVenture } from "@/server/ventures";

/**
 * The venture's badge for other sites: its seal and what its register says now. Cached for ten
 * minutes; `?theme=dark` for a dark page.
 */
export async function GET(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const v = await findVenture(slug);
  if (!v) return new Response("no such venture", { status: 404 });
  const view = await ventureView(v.id);
  if (!view) return new Response("no such venture", { status: 404 });
  const theme = new URL(req.url).searchParams.get("theme") === "dark" ? "dark" : "light";
  const svg = badgeSvg({
    id: v.id,
    name: v.name,
    owners: view.now.holders.filter((h) => h.outstanding > 0).length,
    formed: view.now.formed,
    theme,
  });
  return new Response(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=600, s-maxage=600",
      "access-control-allow-origin": "*",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
    },
  });
}
