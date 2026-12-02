import { ocSignIn } from "@/server/auth/oc";

export const POST = (req: Request) => ocSignIn(req);
