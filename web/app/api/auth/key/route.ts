import { keySignIn } from "@/server/auth/keys";

export const POST = (req: Request) => keySignIn(req);
