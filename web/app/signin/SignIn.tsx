"use client";

import { useEffect, useRef, useState } from "react";
import "@orangecheck/me-client/button.css";
import { OUTCOME_COPY, SignInWithOrangecheck } from "@orangecheck/me-client/react";
import { Working } from "@/components/Working";
import { bearer, messageOf, post } from "@/lib/api";
import { createPasskeyKey, passkeysAvailable, sign, unlockPasskey } from "@/lib/keys";

type Step = { kind: "email" } | { kind: "code"; email: string };

/** What the overlay says while each step is on its way. */
const WAIT: Record<string, [string, string?]> = {
  code: ["Sending your code", "It takes a few seconds to reach your inbox."],
  verify: ["Checking your code"],
  passkey: ["Waiting for your passkey", "Your device asks for your fingerprint, face or PIN."],
  join: [
    "Making your passkey and your key",
    "Your key is made here, on this device. Cohold only ever sees its address.",
  ],
  "oc-open": [
    "Connecting to orangecheck",
    "Finish in the orangecheck window. No window? Allow pop-ups for cohold.space.",
  ],
  oc: ["Signing you in", "orangecheck answered; Cohold is starting your session."],
  going: ["Opening Cohold"],
};
const busyDetail = (b: string) => WAIT[b]?.[1];

export function SignIn({ next, oc }: { next: string; oc: boolean }) {
  const [step, setStep] = useState<Step>({ kind: "email" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [passkeys, setPasskeys] = useState(false);
  const [joinName, setJoinName] = useState("");
  const [joining, setJoining] = useState(false);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => setPasskeys(passkeysAvailable()), []);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  useEffect(() => {
    if (step.kind === "code") codeRef.current?.focus();
  }, [step]);

  // Once a sign-in worked, the overlay stays up until the next page arrives.
  const leaving = useRef(false);
  const leave = (to: string) => {
    leaving.current = true;
    setBusy("going");
    window.location.assign(to);
  };
  const go = (isNew: boolean) => leave(isNew && next === "/home" ? "/key?welcome=1" : next);
  const done = () => {
    if (!leaving.current) setBusy(null);
  };

  async function sendCode(address: string) {
    setBusy("code");
    setError(null);
    try {
      const r = await post("/api/auth/code", { email: address });
      if (!r.ok) {
        setError(messageOf(r, "Something went wrong. Try again."));
        if (typeof r.data.retry_after === "number") setCooldown(r.data.retry_after);
        return;
      }
      setStep({ kind: "code", email: address.trim().toLowerCase() });
      setCode("");
      setCooldown(30);
    } catch {
      setError("Couldn't reach Cohold. Check your connection.");
    } finally {
      done();
    }
  }

  async function verify(value: string) {
    if (step.kind !== "code") return;
    setBusy("verify");
    setError(null);
    try {
      const r = await post("/api/auth/verify", { email: step.email, code: value });
      if (r.ok) return go(r.data.new_person === true);
      setError(messageOf(r, "That didn't work. Try again."));
      setCode("");
      codeRef.current?.focus();
    } catch {
      setError("Couldn't reach Cohold. Check your connection.");
    } finally {
      done();
    }
  }

  /** The popup handed us a token: Cohold's server checks it and starts its own session. */
  async function withOc(token: string) {
    setBusy("oc");
    setError(null);
    try {
      const r = await post("/api/auth/oc", {}, bearer(token));
      if (r.ok) return go(r.data.new_person === true);
      setError(messageOf(r, "orangecheck sign-in didn't work. Try again."));
    } catch {
      setError("Couldn't reach Cohold. Check your connection.");
    } finally {
      done();
    }
  }

  async function joinWithPasskey() {
    if (!joinName.trim()) return setError("Tell us the name you sign with first.");
    setBusy("join");
    setError(null);
    try {
      const c = await post("/api/auth/challenge");
      if (!c.ok) throw new Error(messageOf(c, "Try again."));
      const key = await createPasskeyKey(`${joinName.trim()} · Cohold`);
      const r = await post("/api/auth/key", {
        challenge: c.data.id,
        address: key.address,
        signature: sign(key, String(c.data.statement)),
        create: true,
        kind: "passkey",
        credential_id: key.credentialId ?? null,
        name: joinName.trim(),
      });
      if (r.ok) return leave(next);
      setError(messageOf(r, "Couldn't create your account."));
    } catch (e) {
      setError(
        e instanceof Error && e.name !== "NotAllowedError" ? e.message : "No passkey was made.",
      );
    } finally {
      done();
    }
  }

  async function withPasskey() {
    setBusy("passkey");
    setError(null);
    try {
      const c = await post("/api/auth/challenge");
      if (!c.ok) throw new Error(messageOf(c, "Try again."));
      const key = await unlockPasskey([]);
      const r = await post("/api/auth/key", {
        challenge: c.data.id,
        address: key.address,
        signature: sign(key, String(c.data.statement)),
      });
      if (r.ok) return go(false);
      setError(messageOf(r, "That passkey didn't sign you in."));
    } catch (e) {
      setError(
        e instanceof Error && e.name !== "NotAllowedError" ? e.message : "No passkey was used.",
      );
    } finally {
      done();
    }
  }

  return (
    <div className="card stack wait-host">
      {busy ? <Working what={WAIT[busy]?.[0] ?? "Working"} detail={busyDetail(busy)} /> : null}
      {step.kind === "email" ? (
        <>
          <h1 style={{ fontSize: "1.8rem", margin: 0 }}>Sign in or join</h1>
          {passkeys ? (
            <div className="signin-ways">
              <span className="label">With a passkey</span>
              <button
                type="button"
                className={joining ? "btn big" : "btn primary big"}
                disabled={!!busy}
                onClick={() => {
                  setJoining(false);
                  void withPasskey();
                }}
              >
                {busy === "passkey" ? "Waiting…" : "Sign in"}
              </button>
              <button
                type="button"
                className={joining ? "btn primary big" : "btn big"}
                aria-expanded={joining}
                aria-controls="join-panel"
                disabled={!!busy}
                onClick={() => setJoining((j) => !j)}
              >
                Create an account
              </button>
            </div>
          ) : null}
          {passkeys && joining ? (
            <div className="stack join-panel" id="join-panel">
              <div className="field">
                <label htmlFor="jname">The name you sign with</label>
                <input
                  id="jname"
                  value={joinName}
                  onChange={(e) => setJoinName(e.target.value)}
                  autoComplete="name"
                  // biome-ignore lint/a11y/noAutofocus: the reader just asked for this field
                  autoFocus
                />
              </div>
              <button
                type="button"
                className="btn primary"
                disabled={!!busy}
                onClick={() => void joinWithPasskey()}
              >
                {busy === "join" ? "Waiting for your passkey…" : "Make my passkey and join"}
              </button>
              <p className="hint" style={{ margin: 0 }}>
                Your passkey becomes your signing key. No email needed: add one later for
                invitations and notices by mail.
              </p>
            </div>
          ) : null}
          <form
            className="stack signin-email"
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && email.trim()) void sendCode(email);
            }}
          >
            <p className={passkeys ? "or" : "muted"} style={{ margin: 0 }}>
              {passkeys
                ? "Other ways: an email code"
                : "We'll email you a six-digit code. No password to keep."}
            </p>
            <div className="field">
              <label htmlFor="email">Email</label>
              <input
                id="email"
                type="email"
                autoComplete="email webauthn"
                inputMode="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <button
              type="submit"
              className={passkeys ? "btn" : "btn primary"}
              disabled={!!busy || cooldown > 0}
              style={{ width: "100%" }}
            >
              {busy === "code"
                ? "Sending…"
                : cooldown > 0
                  ? `Wait ${String(cooldown)}s`
                  : "Email me a code"}
            </button>
          </form>
        </>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && code.length === 6) void verify(code);
          }}
        >
          <h1 style={{ fontSize: "1.8rem" }}>Check your email</h1>
          <p className="muted" style={{ margin: 0 }}>
            A code is on its way to <strong style={{ color: "var(--ink)" }}>{step.email}</strong>.
            It works once, for 10 minutes.
          </p>
          <div className="field">
            <label htmlFor="code">Code</label>
            <input
              id="code"
              ref={codeRef}
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              value={code}
              className="mono"
              style={{ fontSize: "1.4rem", letterSpacing: "0.3em" }}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 6);
                setCode(v);
                if (v.length === 6 && !busy) void verify(v);
              }}
              placeholder="000000"
            />
          </div>
          <button
            type="submit"
            className="btn primary"
            disabled={!!busy || code.length !== 6}
            style={{ width: "100%" }}
          >
            {busy === "verify" ? "Checking…" : "Sign in"}
          </button>
          <div className="spread small">
            <button
              type="button"
              className="btn ghost small"
              onClick={() => setStep({ kind: "email" })}
            >
              Different email
            </button>
            <button
              type="button"
              className="btn ghost small"
              disabled={!!busy || cooldown > 0}
              onClick={() => void sendCode(step.email)}
            >
              {cooldown > 0 ? `New code in ${String(cooldown)}s` : "Send a new code"}
            </button>
          </div>
        </form>
      )}
      {step.kind === "email" && oc ? (
        <div className="stack" style={{ borderTop: "1px solid var(--rule)", paddingTop: 16 }}>
          {oc ? (
            <div className="oc-way">
              {/* The overlay goes up after the button's own click has opened the popup: setting it
                  any earlier disables the button first, and orangecheck's button then does nothing. */}
              {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: it only
                  watches the button inside, whose click fires for Enter and Space too. */}
              <div
                onClick={(e) => {
                  if ((e.target as Element).closest("button")) setBusy((b) => b ?? "oc-open");
                }}
              >
                <SignInWithOrangecheck
                  className="btn"
                  style={{ width: "100%" }}
                  disabled={!!busy}
                  onSignedIn={({ token }) => withOc(token)}
                  onOutcome={(o) => {
                    if (o.status !== "signed_in") setBusy((b) => (b === "oc-open" ? null : b));
                    if (o.status === "blocked" || o.status === "failed")
                      setError(OUTCOME_COPY[o.status]);
                  }}
                />
              </div>
              <p className="hint">
                A Bitcoin wallet, email, Google or GitHub. Cohold gets an id for you, not your
                address.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="note danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
