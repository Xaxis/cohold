import { requestCode } from "@/server/auth/flow";

export const POST = (req: Request) => requestCode(req);
