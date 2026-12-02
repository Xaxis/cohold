import { json, signedIn } from "@/server/api";
import { acceptInvite } from "@/server/drafts";

export const POST = signedIn(async (v, input) =>
  json(200, { draft: await acceptInvite(String(input.token), v, String(input.address)) }),
);
