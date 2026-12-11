import { ocUnlink } from "@/server/auth/oc";

export const POST = (req: Request) => ocUnlink(req);
