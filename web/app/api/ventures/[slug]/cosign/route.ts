import { json, signedIn } from "@/server/api";
import { importCosign } from "@/server/backing";
import { backingRefusal, founderVenture } from "@/server/backing-api";
import { env } from "@/server/env";

/** Imports a Cosign project's public cosigners. Seated founders only. */
export function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  return signedIn(async (v, input) => {
    const venture = await founderVenture((await ctx.params).slug, v);
    if (venture instanceof Response) return venture;
    const origins = [...new Set([env().PUBLIC_ORIGIN, new URL(req.url).origin])];
    try {
      return json(200, await importCosign(venture, String(input.url ?? ""), origins));
    } catch (e) {
      return backingRefusal(e);
    }
  })(req);
}
