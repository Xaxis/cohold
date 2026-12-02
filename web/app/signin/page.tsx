import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getViewer } from "@/server/auth/viewer";
import { ocEnabled } from "@/server/env";
import { SignIn } from "./SignIn";

export const metadata: Metadata = { title: "Sign in" };

/** Only same-site paths are followed after signing in. */
function safeNext(n: string | string[] | undefined): string {
  const v = Array.isArray(n) ? n[0] : n;
  return v && /^\/(?!\/)[\w\-./?=&%]*$/.test(v) ? v : "/home";
}

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const next = safeNext((await searchParams).next);
  if (await getViewer()) redirect(next);
  return (
    <div className="narrow" style={{ maxWidth: 460 }}>
      <SignIn next={next} oc={ocEnabled()} />
      <p className="small muted" style={{ marginTop: 16 }}>
        Signing in lets you draft ventures and sign records. Your signing key is made on your device
        and never sent to Cohold.
      </p>
    </div>
  );
}
