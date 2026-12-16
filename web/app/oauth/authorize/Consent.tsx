"use client";

import { useState } from "react";
import { messageOf, post } from "@/lib/api";

/**
 * Allow or deny an app. The server checks the request again and answers where to send the
 * person: back to the app with a one-use code, or with a refusal.
 */
export function Consent(p: {
  params: Record<string, string | undefined>;
  here: string;
  fresh: boolean;
  app: string;
  host: string;
  local: boolean;
  who: string;
  scopes: { scope: string; words: string }[];
  /** What the owner tools do, when the person is Cohold's owner and the app asked for them. */
  owner: string | null;
}) {
  const [owner, setOwner] = useState(false);
  const [busy, setBusy] = useState<"allow" | "deny" | "again" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(allow: boolean) {
    setBusy(allow ? "allow" : "deny");
    setError(null);
    try {
      const r = await post("/api/oauth/consent", { params: p.params, allow, owner });
      if (r.ok && typeof r.data.redirect === "string")
        return window.location.assign(r.data.redirect);
      setError(messageOf(r, "Couldn't answer the app. Try again."));
    } catch {
      setError("Couldn't reach Cohold. Check your connection.");
    }
    setBusy(null);
  }

  async function again() {
    setBusy("again");
    await post("/api/auth/signout").catch(() => null);
    window.location.assign(`/signin?next=${encodeURIComponent(p.here)}`);
  }

  if (!p.fresh)
    return (
      <div className="card stack">
        <h1 style={{ fontSize: "1.6rem", margin: 0 }}>Sign in again to connect {p.app}</h1>
        <p style={{ margin: 0 }}>
          Connecting an app gives it a lasting way into your account, so Cohold asks for a sign-in
          from the last few minutes first.
        </p>
        <button
          type="button"
          className="btn primary"
          disabled={!!busy}
          onClick={() => void again()}
        >
          {busy === "again" ? "One moment…" : "Sign in again"}
        </button>
      </div>
    );

  return (
    <div className="card stack">
      <div>
        <p className="kicker" style={{ margin: 0 }}>
          Signed in as {p.who}
        </p>
        <h1 style={{ fontSize: "1.6rem", margin: "4px 0 0" }}>
          Let <q>{p.app}</q> use your Cohold account?
        </h1>
      </div>
      <p className="note small" style={{ margin: 0 }}>
        After you answer, you go back to <strong>{p.host}</strong>
        {p.local ? ", an app on this computer" : ""}. The app named itself; where it sends you is
        the part it can&apos;t make up. Allow it only if you just asked to connect it.
      </p>
      <div>
        <h2 className="label" style={{ margin: "0 0 8px" }}>
          It will be able to
        </h2>
        <ul className="stack" style={{ margin: 0, paddingLeft: 20 }}>
          {p.scopes.map((s) => (
            <li key={s.scope}>{s.words}</li>
          ))}
        </ul>
      </div>
      {p.owner ? (
        <label className="tick small">
          <input type="checkbox" checked={owner} onChange={(e) => setOwner(e.target.checked)} />
          <span>
            <strong>Also the owner tools.</strong> {p.owner}
          </span>
        </label>
      ) : null}
      <div>
        <h2 className="label" style={{ margin: "0 0 8px" }}>
          It will never be able to
        </h2>
        <ul className="stack" style={{ margin: 0, paddingLeft: 20 }}>
          <li>Sign anything. Every signature is made by your key, in your browser.</li>
          <li>Move shares or cast a vote on its own: it can only prepare them for you.</li>
          <li>See your passkey or your keys&apos; secrets. Cohold never has them either.</li>
        </ul>
      </div>
      <div className="row">
        <button
          type="button"
          className="btn primary"
          disabled={!!busy}
          onClick={() => void answer(true)}
        >
          {busy === "allow" ? "Connecting…" : "Allow"}
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={!!busy}
          onClick={() => void answer(false)}
        >
          {busy === "deny" ? "Saying no…" : "Deny"}
        </button>
      </div>
      {error ? (
        <p role="alert" className="error" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
      <p className="small muted" style={{ margin: 0 }}>
        You can disconnect it any time from <a href="/key#apps">your key</a>.
      </p>
    </div>
  );
}
