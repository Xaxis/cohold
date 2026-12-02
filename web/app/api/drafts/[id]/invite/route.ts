import { json, refuse, signedIn } from "@/server/api";
import { parseEmail } from "@/server/auth/people";
import { inviteFounder } from "@/server/drafts";

export function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return signedIn(async (v, input) => {
    const { id } = await ctx.params;
    const email = parseEmail(input.email);
    if (!email) return refuse(400, "bad_email", "That doesn't look like an email address.");
    return json(200, await inviteFounder(id, v, String(input.founder), email));
  })(req);
}
