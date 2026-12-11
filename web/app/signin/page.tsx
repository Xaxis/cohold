import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Seal } from "@/components/Seal";
import { getViewer } from "@/server/auth/viewer";
import { connectEnabled, ocEnabled } from "@/server/env";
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
        <div className="ceremony" aria-hidden="true">
          <span className="cer-step">
            <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
              <path d="M24 6c-7 0-12 5-12 12v4M36 22v-4c0-7-5-12-12-12" />
              <path d="M18 24v4c0 6 3 10 6 12M30 24v4c0 4-1 8-3 11M24 18c-3 0-6 2-6 6M24 18c3 0 6 2 6 6M24 24v8" />
            </svg>
            <small>your passkey</small>
          </span>
          <span className="cer-arrow" />
          <span className="cer-step">
            <svg viewBox="0 0 64 64" width="40" height="40" aria-hidden="true">
              <circle cx="22" cy="32" r="11" />
              <path d="M33 32h24M49 32v8M42 32v6" />
            </svg>
            <small>a Bitcoin key, made here</small>
          </span>
          <span className="cer-arrow" />
          <span className="cer-step">
            <Seal hex="cohold-door" size={44} />
            <small>your signature</small>
          </span>
        </div>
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
        {connectEnabled() ? (
          <p className="small muted" style={{ margin: 0 }}>
            Every Cohold account also gets an orangecheck identity. Cohold sends orangecheck a
            random id for you, never your email or name; claim it or ignore it from{" "}
            <em>Your key</em>.
          </p>
        ) : null}
      </div>
      <SignIn next={next} oc={ocEnabled()} />
    </div>
  );
}
