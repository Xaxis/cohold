"use client";

import { useEffect, useState } from "react";
import { Seal } from "@/components/Seal";
import { messageOf, post } from "@/lib/api";
import {
  createDeviceKey,
  createPasskeyKey,
  exportDeviceKey,
  passkeysAvailable,
  sign,
} from "@/lib/keys";

interface Props {
  name: string;
  email: string | null;
  keys: { address: string; kind: string; label: string }[];
  next: string | null;
  /** This page, with where the person was going: a sign-in again returns here. */
  here: string;
  /** Signed in within the last ten minutes: adding a key needs that (the server checks too). */
  fresh: boolean;
}

export function KeySetup({ name: initialName, email, keys, next, here, fresh }: Props) {
  const [name, setName] = useState(initialName);
  const [saved, setSaved] = useState(!!initialName);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [passkeys, setPasskeys] = useState(true);
  const [wallet, setWallet] = useState<{ id: string; statement: string } | null>(null);
  const [walletAddress, setWalletAddress] = useState("");
  const [walletSig, setWalletSig] = useState("");
  const [backup, setBackup] = useState<string | null>(null);

  useEffect(() => setPasskeys(passkeysAvailable()), []);

  async function saveName() {
    setError(null);
    const r = await post("/api/me", { name });
    if (!r.ok) return setError(messageOf(r, "Couldn't save your name."));
    setSaved(true);
  }

  async function register(kind: "passkey" | "device") {
    setBusy(kind);
    setError(null);
    try {
      const c = await post("/api/keys/challenge");
      if (!c.ok) throw new Error(messageOf(c, "Try again."));
      const key =
        kind === "passkey"
          ? await createPasskeyKey(`${name || email || "Cohold"} · Cohold key`)
          : createDeviceKey();
      const r = await post("/api/keys", {
        challenge: c.data.id,
        address: key.address,
        signature: sign(key, String(c.data.statement)),
        kind,
        credential_id: key.credentialId ?? null,
        label: kind === "passkey" ? "Passkey" : "This browser",
      });
      if (!r.ok) throw new Error(messageOf(r, "Couldn't add the key."));
      if (kind === "device") setBackup(key.priv);
      else done();
    } catch (e) {
      setError(
        e instanceof Error && e.name !== "NotAllowedError" ? e.message : "No passkey was made.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function startWallet() {
    setError(null);
    const c = await post("/api/keys/challenge");
    if (!c.ok) return setError(messageOf(c, "Try again."));
    setWallet({ id: String(c.data.id), statement: String(c.data.statement) });
  }

  async function finishWallet() {
    if (!wallet) return;
    setBusy("wallet");
    setError(null);
    const r = await post("/api/keys", {
      challenge: wallet.id,
      address: walletAddress.trim(),
      signature: walletSig.trim(),
      kind: "wallet",
      label: "Wallet",
    });
    setBusy(null);
    if (!r.ok) {
      setWallet(null);
      return setError(`${messageOf(r, "That didn't verify.")} Start again for a fresh statement.`);
    }
    done();
  }

  const done = () => window.location.assign(next ?? "/key");

  return (
    <div className="stack key-steps">
      <section className="card stack" data-done={saved && name.trim() ? "" : undefined}>
        <h2>Your name</h2>
        <p className="muted small" style={{ margin: 0 }}>
          The name founders and owners see next to your signature. It goes into records you sign, so
          use the name you'd sign a contract with, or a pseudonym you'll keep.
        </p>
        <div className="row" style={{ flexWrap: "nowrap" }}>
          <input
            aria-label="Your name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setSaved(false);
            }}
          />
          {saved ? (
            <span className="saved-mark" role="status">
              Saved
            </span>
          ) : (
            <button
              type="button"
              className="btn primary"
              disabled={!name.trim()}
              onClick={() => void saveName()}
            >
              Save
            </button>
          )}
        </div>
      </section>

      <section className="card stack" data-done={keys.length ? "" : undefined}>
        <h2>Your signing keys</h2>
        {keys.length ? (
          <ul className="stack" style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {keys.map((k) => (
              <li key={k.address} className="spread" style={{ alignItems: "center" }}>
                <span className="row" style={{ gap: 12, flexWrap: "nowrap", minWidth: 0 }}>
                  <Seal hex={k.address} size={36} />
                  <span style={{ minWidth: 0 }}>
                    <span className="pill ok">{k.kind}</span>{" "}
                    <span className="hash">{k.address}</span>
                  </span>
                </span>
                {k.kind === "device" ? (
                  <button
                    type="button"
                    className="btn small ghost"
                    onClick={() => {
                      const held = exportDeviceKey(k.address);
                      if (held) return setBackup(held);
                      setBackup(null);
                      setError(
                        "This key is kept in another browser, not this one. Open Cohold there to back it up.",
                      );
                    }}
                  >
                    Back up
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            You need a key to sign a charter, accept shares or vote. It is a Bitcoin key, made here
            on your device. Cohold only ever sees its address.
          </p>
        )}
        {fresh ? null : (
          <p className="note small" style={{ margin: 0 }}>
            A key signs under your name, so adding one needs a sign-in from the last ten minutes.{" "}
            <button
              type="button"
              className="btn ghost small"
              onClick={() =>
                void post("/api/auth/signout").finally(() =>
                  window.location.assign(`/signin?next=${encodeURIComponent(here)}`),
                )
              }
            >
              Sign in again
            </button>
          </p>
        )}
        <div className="row">
          {passkeys ? (
            <button
              type="button"
              className={keys.length ? "btn" : "btn primary"}
              disabled={!!busy || !saved || !fresh}
              onClick={() => void register("passkey")}
            >
              {busy === "passkey"
                ? "Waiting for your passkey…"
                : keys.length
                  ? "Add a passkey key"
                  : "Make a key with a passkey"}
            </button>
          ) : null}
          <button
            type="button"
            className="btn"
            disabled={!!busy || !saved || !fresh}
            onClick={() => void register("device")}
          >
            Keep a key in this browser
          </button>
          <button
            type="button"
            className="btn"
            disabled={!!busy || !saved || !fresh}
            onClick={() => void startWallet()}
          >
            Use my own wallet
          </button>
        </div>
        {!saved ? <p className="hint">Save your name first.</p> : null}
        <p className="hint">
          A passkey key is recreated from your passkey on any device it syncs to: nothing to write
          down. A browser key lives only here, so back it up.
        </p>
        {wallet ? (
          <div className="stack fade">
            <p className="small" style={{ margin: 0 }}>
              Sign this message with your wallet&apos;s “sign message” (BIP-322), then paste the
              address and signature.
            </p>
            <pre>{wallet.statement}</pre>
            <div className="field">
              <label htmlFor="waddr">Address</label>
              <input
                id="waddr"
                value={walletAddress}
                onChange={(e) => setWalletAddress(e.target.value)}
                placeholder="bc1…"
              />
            </div>
            <div className="field">
              <label htmlFor="wsig">Signature</label>
              <textarea
                id="wsig"
                value={walletSig}
                onChange={(e) => setWalletSig(e.target.value)}
                style={{ minHeight: 70 }}
              />
            </div>
            <button
              type="button"
              className="btn primary"
              disabled={busy === "wallet"}
              onClick={() => void finishWallet()}
            >
              Add this key
            </button>
          </div>
        ) : null}
        {backup ? (
          <div className="note warn stack">
            <p style={{ margin: 0 }}>
              This is the private key kept in this browser. Store it somewhere safe and offline.
              Anyone with it can sign as you.
            </p>
            <pre>{backup}</pre>
            <button type="button" className="btn small" onClick={done}>
              I&apos;ve stored it
            </button>
          </div>
        ) : null}
      </section>
      {error ? (
        <p role="alert" className="note danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
