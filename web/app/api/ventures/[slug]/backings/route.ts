import { json, readBody, refuse } from "@/server/api";
import { take } from "@/server/auth/limits";
import { clientIp, ipPrefix } from "@/server/auth/people";
import { optionalViewer } from "@/server/auth/viewer";
import { MAX_GIFT, MIN_GIFT, startGift } from "@/server/backing";
import { backingRefusal } from "@/server/backing-api";
import { findVenture } from "@/server/ventures";

/**
 * Starts a gift: asks the founders' Lightning provider for an invoice. Open to anyone, signed in
 * or not; the invoice is paid from the backer's own wallet.
 */
export async function POST(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const input = await readBody(req, 2048);
  if (input instanceof Response) return input;
  const venture = await findVenture((await ctx.params).slug);
  if (!venture) return refuse(404, "not_found", "No such venture.");
  const amount = input.amount_sats;
  if (
    typeof amount !== "number" ||
    !Number.isSafeInteger(amount) ||
    amount < MIN_GIFT ||
    amount > MAX_GIFT
  ) {
    return refuse(
      400,
      "bad_amount",
      `Give between ${MIN_GIFT} and ${MAX_GIFT.toLocaleString("en-US")} sats.`,
    );
  }
  const text = (x: unknown, max: number) =>
    typeof x === "string" ? x.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, max) : "";
  const viewer = await optionalViewer(req);
  if (viewer instanceof Response) return viewer;
  const name = text(input.name, 80) || viewer?.name || "A patron";
  const note = text(input.note, 140);
  const ip = ipPrefix(clientIp(req.headers));
  const room = await take([
    { name: "gift-ip-h", who: ip, limit: 30, windowSec: 3600 },
    { name: "gift-venture-h", who: venture.id, limit: 300, windowSec: 3600 },
  ]);
  if (!room.ok) {
    return refuse(429, "slow_down", "Too many invoices from here. Try again later.", {
      retry_after: room.retryAfterSec,
    });
  }
  try {
    const gift = await startGift(venture, { amount, name, note }, viewer?.personId ?? null);
    return json(200, gift);
  } catch (e) {
    return backingRefusal(e);
  }
}
