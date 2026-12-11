/**
 * "Sign out everywhere" at orangecheck reaches Cohold's own sessions. A session started by
 * orangecheck sign-in keeps its token's revocation handle; orangecheck's list of ended handles for
 * cohold.space is read once a minute (signed with the project's secret), so a session someone ended
 * there ends here within about two minutes. The handles name nobody.
 *
 * While the list can't be read: reads go on, writes wait (503), so a short outage never signs
 * anyone out and never lets a session someone ended keep changing things.
 */
import {
  integratorRevocationCheck,
  type RevocationCheck,
  type RevocationStatus,
} from "@orangecheck/auth-core";
import { env } from "../env";
import type { OcClaims } from "./sessions";

let check: RevocationCheck | null | undefined;

export async function ocSessionStatus(c: OcClaims): Promise<RevocationStatus> {
  if (check === undefined) {
    const { OC_PROJECT_KEY, OC_SIGNING_SECRET } = env();
    check =
      OC_PROJECT_KEY && OC_SIGNING_SECRET
        ? integratorRevocationCheck({
            projectKey: OC_PROJECT_KEY,
            signingSecret: OC_SIGNING_SECRET,
          })
        : null;
  }
  // Without the project's keys there is no list to read; such sessions can't start either.
  if (!check) return "unverified";
  return check.status(c);
}

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);
export const isWrite = (method: string) => !SAFE.has(method.toUpperCase());
