import { json, refuse, signedIn } from "@/server/api";
import { deleteAccount } from "@/server/auth/forget";
import { pg } from "@/server/db";

/** Updates the name a person signs with. */
export const POST = signedIn(async (v, input) => {
  const name = typeof input.name === "string" ? input.name.normalize("NFC").trim() : "";
  if (name.length < 1 || name.length > 80)
    return refuse(400, "bad_name", "Names are 1 to 80 characters.");
  await pg()`update cohold.people set display_name = ${name}, updated_at = now() where id = ${v.personId}`;
  return json(200, { ok: true });
});

/** Deletes the account: `{ "confirm": "delete" }`, from a sign-in in the last ten minutes. */
export const DELETE = (req: Request) => deleteAccount(req);
