import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Seal } from "@/components/Seal";
import { safeNext } from "@/lib/next";
import { getViewer } from "@/server/auth/viewer";
import { connectEnabled, ocEnabled } from "@/server/env";
import { SignIn } from "./SignIn";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  if (await getViewer()) redirect(next);
  return (
    <div className={sp.deleted === "1" ? "door deleted" : "door"}>
      {sp.deleted === "1" ? (
        <div className="aside" role="status">
          <p className="kicker" style={{ margin: 0 }}>
            Account deleted
          </p>
          <h2 style={{ fontSize: "clamp(1.8rem, 3.2vw, 2.6rem)", margin: 0 }}>
            Cohold has forgotten you
          </h2>
          <p className="lede" style={{ fontSize: "1.1rem", margin: 0 }}>
            Your email, name, drafts and sign-in history are gone, and Cohold no longer knows which
            keys are yours. Records you signed stay on their registers, and your keys still work:
            join again with the same passkey or wallet to sign for your ventures.
          </p>
        </div>
      ) : (
        <div className="aside">
          <p className="kicker" style={{ margin: 0 }}>
            Your keys, your signature
          </p>
          <h2 style={{ fontSize: "clamp(1.8rem, 3.2vw, 2.6rem)", margin: 0 }}>
            A signing key made from your passkey, on your device
          </h2>
          <p className="lede" style={{ fontSize: "1.1rem", margin: 0 }}>
            Signing in lets you draft ventures and sign records. Your signing key is made on your
            device and never sent to Cohold. No seed phrase, no wallet to install.
          </p>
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
          {connectEnabled() ? (
            <p className="small muted" style={{ margin: 0 }}>
              Every Cohold account also gets an orangecheck identity. Cohold sends orangecheck a
              random id for you, never your email or name; claim it or ignore it from{" "}
              <em>Your key</em>.
            </p>
          ) : null}
        </div>
      )}
      <SignIn next={next} oc={ocEnabled()} />
    </div>
  );
}
