import { backfill } from "@/server/auth/connect";
import { retryForgotten } from "@/server/auth/forget";
import { sweep } from "@/server/auth/sessions";
import { env } from "@/server/env";
import { sweepOauth } from "@/server/mcp/store";
import { submitMissing, upgradeAnchors } from "@/server/register/anchors";
import { checkpointAll } from "@/server/register/witness";

/**
 * Every ten minutes: sign the witness checkpoints that are due, submit signatures whose first
 * submission failed, upgrade pending OpenTimestamps proofs, give a few more people their
 * orangecheck identity (OC Connect); hourly, sweep expired sign-in rows and connected-app rows, and
 * retry deleting the orangecheck identities of deleted accounts that orangecheck couldn't take.
 */
export async function GET(req: Request) {
  if (req.headers.get("authorization") !== `Bearer ${env().CRON_SECRET}`)
    return new Response("unauthorized", { status: 401 });
  const hourly = new Date().getMinutes() < 10;
  // Each step stands alone: one that fails (a block explorer down, a slow provider) is reported
  // and retried next run, and the others still do their work.
  const failed: string[] = [];
  const step = async <T>(name: string, run: () => Promise<T>): Promise<T | null> => {
    try {
      return await run();
    } catch (e) {
      console.error(`cron step ${name} failed`, e);
      failed.push(name);
      return null;
    }
  };
  const checkpoints = await step("checkpoints", checkpointAll);
  const submitted = await step("submit", () => submitMissing(20));
  const anchors = await step("anchors", () => upgradeAnchors(40, 300));
  const connect = await step("connect", () => backfill(10));
  const swept = hourly ? await step("sweep", sweep) : null;
  const apps = hourly ? await step("apps", sweepOauth) : null;
  const forgotten = hourly ? await step("forgotten", () => retryForgotten(20)) : null;
  return Response.json(
    { checkpoints, submitted, anchors, connect, swept, apps, forgotten, failed },
    { status: failed.length ? 500 : 200 },
  );
}
