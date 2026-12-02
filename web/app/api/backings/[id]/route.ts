import { json, refuse } from "@/server/api";
import { giftStatus } from "@/server/backing";

/** Where a gift stands; an open one is rechecked with the founders' provider. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[0-9A-Za-z]{22}$/.test(id)) return refuse(404, "not_found", "No such gift.");
  const g = await giftStatus(id);
  if (!g) return refuse(404, "not_found", "No such gift.");
  return json(200, g);
}
