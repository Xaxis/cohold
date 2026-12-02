import { addKey } from "@/server/auth/keys";

export const POST = (req: Request) => addKey(req);
