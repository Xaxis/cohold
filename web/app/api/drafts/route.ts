import { json, signedIn } from "@/server/api";
import { createDraft } from "@/server/drafts";

export const POST = signedIn(async (v) => json(200, { id: await createDraft(v) }));
