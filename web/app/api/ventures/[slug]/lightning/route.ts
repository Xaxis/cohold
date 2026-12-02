import { json, refuse, signedIn } from "@/server/api";
import { setLightningAddress } from "@/server/backing";
import { backingRefusal, founderVenture } from "@/server/backing-api";
import { parseLightningAddress } from "@/server/lightning";

/** Sets (or clears) the Lightning address patrons' gifts go to. Seated founders only. */
export function PUT(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  return signedIn(async (v, input) => {
    const venture = await founderVenture((await ctx.params).slug, v);
    if (venture instanceof Response) return venture;
    const raw = typeof input.address === "string" ? input.address.trim() : "";
    const address = raw ? parseLightningAddress(raw) : null;
    if (raw && !address)
      return refuse(400, "bad_address", "That isn't a Lightning address (name@domain).");
    try {
      await setLightningAddress(venture.id, address, v.personId);
    } catch (e) {
      return backingRefusal(e);
    }
    return json(200, { ok: true, address });
  })(req);
}
