import { json, signedIn } from "@/server/api";
import { createRecord } from "@/server/register/store";

/** Stores a record to collect signatures on; answers its id and who must sign. */
export const POST = signedIn(async (v, input) => {
  const { record, needs } = await createRecord(input.body, v.personId);
  return json(200, { id: record.id, needs });
}, 80_000);
