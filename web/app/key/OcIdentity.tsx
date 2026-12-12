"use client";

import "@orangecheck/me-client/button.css";
import { OUTCOME_COPY, SignInWithOrangecheck } from "@orangecheck/me-client/react";
import { useState } from "react";
import { Working } from "@/components/Working";
import { bearer, messageOf, post } from "@/lib/api";

const short = (did: string) => `${did.slice(0, 11)}…${did.slice(-4)}`;

const WAIT: Record<string, string> = {
  "oc-open": "Connecting to orangecheck",
  link: "Linking orangecheck",
  unlink: "Unlinking orangecheck",
  claim: "Asking orangecheck for your claim link",
  again: "Signing you out",
};
const WAIT_DETAIL: Record<string, string | undefined> = {
  "oc-open": "Finish in the orangecheck window. No window? Allow pop-ups for cohold.space.",
  claim: "ochk.app opens next.",
};

/**
 * The person's orangecheck: the identity they sign in with, if linked, and the one Cohold made for
 * them (OC Connect), which they can claim at ochk.app. Linking, unlinking and claiming each need a
 * sign-in from the last few minutes; the server checks that too.
 */
export function OcIdentity({
  oc,
  didOc,
  didConnect,
  connect,
  fresh,
  otherWayIn,
}: {
  /** Sign in with orangecheck is set up. */
  oc: boolean;
  didOc: string | null;
  didConnect: string | null;
  /** OC Connect is set up. */
  connect: boolean;
  fresh: boolean;
  otherWayIn: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(name: string, run: () => Promise<void>) {
    setBusy(name);
    setError(null);
    try {
      await run();
    } catch {
      setError("Couldn't reach Cohold. Check your connection.");
    } finally {
      setBusy(null);
    }
  }

  const link = (token: string) =>
    act("link", async () => {
      const r = await post("/api/auth/oc", { link: true }, bearer(token));
      if (!r.ok) return setError(messageOf(r, "Couldn't link orangecheck."));
      window.location.reload();
    });
  const unlink = () =>
    act("unlink", async () => {
      const r = await post("/api/auth/oc/unlink");
      if (!r.ok) return setError(messageOf(r, "Couldn't unlink orangecheck."));
      window.location.assign(r.data.signed_out === true ? "/signin?next=/key" : "/key");
    });
  const claim = () =>
    act("claim", async () => {
      const r = await post("/api/auth/oc/claim");
      if (!r.ok || typeof r.data.url !== "string")
        return setError(messageOf(r, "Couldn't make a claim link."));
      window.location.assign(r.data.url);
    });
  const again = () =>
    act("again", async () => {
      await post("/api/auth/signout");
      window.location.assign("/signin?next=/key");
    });

  if (!oc && !connect) return null;
  return (
    <section className="card stack oc-id wait-host" id="orangecheck" aria-labelledby="oc-h">
      {busy ? <Working what={WAIT[busy] ?? "Working"} detail={WAIT_DETAIL[busy]} /> : null}
      <div>
        <p className="kicker" style={{ margin: 0 }}>
          Identity
        </p>
        <h2 id="oc-h" style={{ margin: 0 }}>
          orangecheck
        </h2>
      </div>

      {didOc ? (
        <div className="oc-row">
          <p style={{ margin: 0 }}>
            You sign in with orangecheck as <code className="mono">{short(didOc)}</code>.
          </p>
          {otherWayIn ? (
            <button
              type="button"
              className="btn ghost small"
              disabled={!!busy || !fresh}
              onClick={() => void unlink()}
            >
              {busy === "unlink" ? "Unlinking…" : "Unlink"}
            </button>
          ) : null}
        </div>
      ) : oc ? (
        <div className="stack">
          <p style={{ margin: 0 }}>
            Link your orangecheck account to sign in to this Cohold account with it too.
          </p>
          {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: it only
              watches the button inside, whose click fires for Enter and Space too. */}
          <div
            onClick={(e) => {
              if ((e.target as Element).closest("button")) setBusy((b) => b ?? "oc-open");
            }}
          >
            <SignInWithOrangecheck
              className="btn"
              label="Continue with orangecheck"
              disabled={!!busy || !fresh}
              onSignedIn={({ token }) => link(token)}
              onOutcome={(o) => {
                if (o.status !== "signed_in") setBusy((b) => (b === "oc-open" ? null : b));
                if (o.status === "blocked" || o.status === "failed")
                  setError(OUTCOME_COPY[o.status]);
              }}
            />
          </div>
        </div>
      ) : null}

      {didConnect && !didOc ? (
        <div className="stack oc-made">
          <p style={{ margin: 0 }}>
            Cohold made you an orangecheck identity,{" "}
            <code className="mono">{short(didConnect)}</code>, from a random id: orangecheck has
            nothing else of yours. It's yours to claim at ochk.app, or to ignore.
          </p>
          <div>
            <button
              type="button"
              className="btn"
              disabled={!!busy || !fresh}
              onClick={() => void claim()}
            >
              {busy === "claim" ? "Opening ochk.app…" : "Claim it at ochk.app"}
            </button>
          </div>
          {oc ? (
            <p className="hint" style={{ margin: 0 }}>
              Once it's claimed, come back and link orangecheck here, so signing in with orangecheck
              reaches this account.
            </p>
          ) : null}
        </div>
      ) : connect && !didOc ? (
        <p className="hint" style={{ margin: 0 }}>
          Your orangecheck identity is on its way; it appears here within a few minutes.
        </p>
      ) : null}

      {!fresh ? (
        <p className="note small" style={{ margin: 0 }}>
          For your safety, linking, unlinking and claiming need a sign-in from the last ten minutes.{" "}
          <button
            type="button"
            className="btn ghost small"
            disabled={!!busy}
            onClick={() => void again()}
          >
            Sign in again
          </button>
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="note danger" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
