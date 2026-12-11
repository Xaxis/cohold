"use client";

import { useEffect, useRef, useState } from "react";
import "@orangecheck/me-client/button.css";
import { OUTCOME_COPY, SignInWithOrangecheck } from "@orangecheck/me-client/react";
import { messageOf, post } from "@/lib/api";
import { createPasskeyKey, passkeysAvailable, sign, unlockPasskey } from "@/lib/keys";

type Step = { kind: "email" } | { kind: "code"; email: string };

export function SignIn({ next, oc }: { next: string; oc: boolean }) {
  const [step, setStep] = useState<Step>({ kind: "email" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [passkeys, setPasskeys] = useState(false);
  const [joinName, setJoinName] = useState("");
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

  const go = (isNew: boolean) =>
    window.location.assign(isNew && next === "/home" ? "/key?welcome=1" : next);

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
      setBusy(null);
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
      setBusy(null);
    }
  }

  /** The popup handed us a token: Cohold's server checks it and starts its own session. */
  async function withOc(token: string) {
    setBusy("oc");
    setError(null);
    try {
      const r = await post("/api/auth/oc", { token });
      if (r.ok) return go(r.data.new_person === true);
      setError(messageOf(r, "orangecheck sign-in didn't work. Try again."));
    } catch {
      setError("Couldn't reach Cohold. Check your connection.");
    } finally {
      setBusy(null);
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
      if (r.ok) return window.location.assign(next);
      setError(messageOf(r, "Couldn't create your account."));
    } catch (e) {
      setError(
        e instanceof Error && e.name !== "NotAllowedError" ? e.message : "No passkey was made.",
      );
    } finally {
      setBusy(null);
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
      setBusy(null);
    }
  }

  return (
    <div className="card stack">
      {step.kind === "email" ? (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && email.trim()) void sendCode(email);
          }}
        >
          <h1 style={{ fontSize: "1.8rem" }}>Sign in or join</h1>
          <p className="muted" style={{ margin: 0 }}>
            We&apos;ll email you a six-digit code. No password to keep.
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
            className="btn primary"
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
      {step.kind === "email" && (oc || passkeys) ? (
        <div className="stack" style={{ borderTop: "1px solid var(--rule)", paddingTop: 16 }}>
          {passkeys ? (
            <button
              type="button"
              className="btn"
              disabled={!!busy}
              style={{ width: "100%" }}
              onClick={() => void withPasskey()}
            >
              {busy === "passkey"
                ? "Waiting for your passkey…"
                : "Sign in with your Cohold passkey"}
            </button>
          ) : null}
          {passkeys ? (
            <details>
              <summary className="small">New here? Join with just a passkey, no email</summary>
              <div className="stack">
                <div className="field">
                  <label htmlFor="jname">The name you sign with</label>
                  <input
                    id="jname"
                    value={joinName}
                    onChange={(e) => setJoinName(e.target.value)}
                    autoComplete="name"
                  />
                </div>
                <button
                  type="button"
                  className="btn seal"
                  disabled={!!busy}
                  onClick={() => void joinWithPasskey()}
                >
                  {busy === "join" ? "Waiting for your passkey…" : "Make my passkey and join"}
                </button>
                <p className="hint" style={{ margin: 0 }}>
                  Your passkey becomes your signing key too. Add an email later if you want
                  invitations and notices by mail.
                </p>
              </div>
            </details>
          ) : null}
          {oc ? (
            <div className="oc-way">
              <SignInWithOrangecheck
                className="btn"
                style={{ width: "100%" }}
                disabled={!!busy}
                onSignedIn={({ token }) => withOc(token)}
                onOutcome={(o) => {
                  if (o.status === "blocked" || o.status === "failed")
                    setError(OUTCOME_COPY[o.status]);
                }}
              />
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
