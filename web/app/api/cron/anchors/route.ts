import { backfill } from "@/server/auth/connect";
import { sweep } from "@/server/auth/sessions";
import { env } from "@/server/env";
import { sweepOauth } from "@/server/mcp/store";
import { submitMissing, upgradeAnchors } from "@/server/register/anchors";
import { checkpointAll } from "@/server/register/witness";

/**
 * Every ten minutes: sign the witness checkpoints that are due, submit signatures whose first
 * submission failed, upgrade pending OpenTimestamps proofs, give a few more people their
 * orangecheck identity (OC Connect); hourly, sweep expired sign-in rows and connected-app rows.
 */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${env().CRON_SECRET}`)
    return new Response("unauthorized", { status: 401 });
  const checkpoints = await checkpointAll();
  const submitted = await submitMissing(20);
  const anchors = await upgradeAnchors(40, 300);
  const connect = await backfill(10);
  const hourly = new Date().getMinutes() < 10;
  const swept = hourly ? await sweep() : null;
  const apps = hourly ? await sweepOauth() : null;
  return Response.json({ checkpoints, submitted, anchors, connect, swept, apps });
}
