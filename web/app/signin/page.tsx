import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Seal } from "@/components/Seal";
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
    <div className="door">
      <div className="aside">
        <Seal hex="cohold-door" size={150} label="COHOLD" />
        <p className="kicker" style={{ margin: 0 }}>
          Your keys, your signature
        </p>
        <h2 style={{ fontSize: "clamp(1.8rem, 3.2vw, 2.6rem)", margin: 0 }}>
          A signing key made from your passkey, <em>on your device</em>
        </h2>
        <p className="lede" style={{ fontSize: "1.1rem", margin: 0 }}>
          Signing in lets you draft ventures and sign records. Your signing key is made on your
          device and never sent to Cohold. No seed phrase, no wallet to install.
        </p>
      </div>
      <SignIn next={next} oc={ocEnabled()} />
    </div>
  );
}
