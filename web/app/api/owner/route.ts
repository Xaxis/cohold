import { answerOwner } from "@/server/ops";
import { ownerDeps } from "@/server/owner-console";

/** The owner contract (web/server/ops.ts): signed requests from the owner's operations console. */
const handle = (req: Request) => answerOwner(req, ownerDeps);
export const GET = handle;
export const POST = handle;
