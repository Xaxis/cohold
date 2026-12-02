import { newChallenge } from "@/server/auth/keys";

/** A statement for a key to sign, to sign in with it. */
export const POST = (req: Request) => newChallenge(req, "sign_in");
