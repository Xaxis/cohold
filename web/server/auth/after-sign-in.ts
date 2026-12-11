/**
 * What follows a sign-in once the response is on its way: an orangecheck identity for someone
 * without one (OC Connect; never for orangecheck sign-in), and an event for the owner's console.
 * Neither can slow or fail the sign-in itself.
 */
import { after } from "next/server";
import { pushEvents } from "../ops";
import { provision } from "./connect";

export function afterSignIn(
  personId: string,
  how: { joined: boolean; via: "email" | "key" | "oc"; quiet: boolean },
) {
  after(async () => {
    if (how.via !== "oc")
      await provision(personId).catch((e: unknown) =>
        console.error("connect provision failed:", e instanceof Error ? e.message : e),
      );
    if (how.quiet) return;
    await pushEvents([
      { type: how.joined ? "user.signup" : "user.signin", user: personId, props: { via: how.via } },
    ]);
  });
}
