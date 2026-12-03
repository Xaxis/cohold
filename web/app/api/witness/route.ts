import { WITNESS_GRACE_BLOCKS } from "@cohold/protocol";
import { HEARTBEAT_BLOCKS, witnessAddress } from "@/server/register/witness";

/**
 * This host's publication witness (DECISIONS D16): the key new charters name, how long it may go
 * quiet before it stops counting, and how often it checkpoints even with nothing new.
 */
export function GET() {
  return Response.json(
    {
      address: witnessAddress(),
      grace_blocks: WITNESS_GRACE_BLOCKS,
      heartbeat_blocks: HEARTBEAT_BLOCKS,
    },
    { headers: { "cache-control": "public, max-age=300" } },
  );
}
