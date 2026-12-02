import { newChallenge } from "@/server/auth/keys";

/** A statement for a new key to sign, proving the person controls it. */
export const POST = (req: Request) => newChallenge(req, "add_key");
