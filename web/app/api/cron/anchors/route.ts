import { sweep } from "@/server/auth/sessions";
import { env } from "@/server/env";
import { submitMissing, upgradeAnchors } from "@/server/register/anchors";

/**
 * Every ten minutes: submit signatures whose first submission failed, upgrade pending
 * OpenTimestamps proofs; hourly, sweep expired sign-in rows.
 */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${env().CRON_SECRET}`)
    return new Response("unauthorized", { status: 401 });
  const submitted = await submitMissing(20);
  const anchors = await upgradeAnchors(40, 300);
  const swept = new Date().getMinutes() < 10 ? await sweep() : null;
  return Response.json({ submitted, anchors, swept });
}
