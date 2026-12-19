"use client";

import { type RecordBody, signRecord, stampMessage } from "@cohold/protocol";
import { useEffect, useMemo, useState } from "react";
import { messageOf, post } from "@/lib/api";
import { deviceKeys, type LocalKey, sign, unlockPasskey } from "@/lib/keys";

export interface MyKey {
  address: string;
  kind: "passkey" | "device" | "wallet";
  credential_id: string | null;
}

/** OC Stamp times: whole seconds, UTC. */
const nowStamp = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

export function SignPanel({
  recordId,
  body,
  bytes,
  keys,
  signed,
  danger,
}: {
  recordId: string;
  body: RecordBody;
  bytes: string;
  keys: MyKey[];
  /** The viewer's keys that have signed this already. */
  signed: string[];
  danger: number;
}) {
  // The signing time is part of the signed message. It is taken in the browser once the page is
  // live, never during the server render, so what is shown is exactly what gets signed.
  const [signedAt, setSignedAt] = useState<string | null>(null);
  useEffect(() => setSignedAt(nowStamp()), []);
  const [chosen, setChosen] = useState(keys[0]?.address ?? "");
  const [ack, setAck] = useState(danger === 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [walletSig, setWalletSig] = useState("");
  const key = keys.find((k) => k.address === chosen);
  const shown = useMemo(
    () => (chosen && signedAt ? stampMessage(body, chosen, signedAt) : null),
    [body, chosen, signedAt],
  );

  async function go() {
    if (!key || !shown || !signedAt) return;
    setBusy(true);
    setError(null);
    try {
      let local: LocalKey | undefined;
      if (key.kind === "passkey") {
        local = await unlockPasskey(key.credential_id ? [key.credential_id] : []);
        if (local.address !== key.address)
          throw new Error(
            "That passkey makes a different key. Choose the one you set up for this address.",
          );
      } else if (key.kind === "device") {
        local = deviceKeys().find((k) => k.address === key.address);
        if (!local)
          throw new Error("This browser doesn't hold that key. Use the browser where you made it.");
      }
      const envelope = await signRecord(
        body,
        {
          address: key.address,
          signMessage: async (m) => {
            if (local) return sign(local, m);
            if (m !== shown.id) throw new Error("Unexpected message.");
            if (!walletSig.trim()) throw new Error("Paste the signature from your wallet first.");
            return walletSig.trim();
          },
        },
        signedAt,
      );
      if (envelope.id !== shown.id)
        throw new Error("The signed message differs from the one shown. Nothing was sent.");
      const r = await post(`/api/records/${recordId}/stamps`, { envelope });
      if (!r.ok) throw new Error(messageOf(r, "The signature was refused."));
      // Stays busy while the page leaves, so the signature can't be sent twice.
      if (r.data.slug) window.location.assign(`/v/${String(r.data.slug)}?formed=1`);
      else window.location.reload();
    } catch (e) {
      setError(
        e instanceof Error && e.name !== "NotAllowedError" ? e.message : "Signing was cancelled.",
      );
      setBusy(false);
    }
  }

  if (keys.length === 0 && signed.length > 0) {
    return (
      <div className="card stack" role="status">
        <h2 style={{ margin: 0 }}>Signed</h2>
        <p className="small" style={{ margin: 0 }}>
          Your signature is in. The record counts once everyone it names has signed: the list above
          shows who is left.
        </p>
      </div>
    );
  }

  if (keys.length === 0) {
    return (
      <div className="card stack">
        <h2>Sign</h2>
        <p className="small" style={{ margin: 0 }}>
          None of your keys is asked to sign this. If it should be,{" "}
          <a href={`/key?next=/r/${recordId}`}>add the key</a> it names.
        </p>
      </div>
    );
  }

  return (
    <div className="card stack">
      <h2 style={{ margin: 0 }}>Sign</h2>
      {keys.length > 1 ? (
        <div>
          <label htmlFor="key">Sign with</label>
          <select id="key" value={chosen} onChange={(e) => setChosen(e.target.value)}>
            {keys.map((k) => (
              <option key={k.address} value={k.address}>
                {k.kind}: {k.address.slice(0, 14)}…{k.address.slice(-6)}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <p className="small" style={{ margin: 0 }}>
          With your {key?.kind} key <span className="hash">{chosen}</span>
        </p>
      )}
      <details>
        <summary className="small">Exactly what your key signs</summary>
        <div className="stack small">
          <p style={{ margin: 0 }}>
            Your key signs an OC Stamp over this record&apos;s bytes. The stamp below names the
            record by its SHA-256 hash; its id is the 64 characters your key actually signs.
          </p>
          <pre>{shown?.message}</pre>
          <p style={{ margin: 0 }}>
            Stamp id: <span className="hash">{shown?.id}</span>
          </p>
          <p style={{ margin: 0 }}>Record bytes (canonical JSON):</p>
          <pre style={{ maxHeight: 220, overflow: "auto" }}>{bytes}</pre>
        </div>
      </details>
      {key?.kind === "wallet" ? (
        <div className="stack">
          <p className="small" style={{ margin: 0 }}>
            In your wallet, sign this exact text with “sign message” (BIP-322), then paste the
            signature:
          </p>
          <pre>{shown?.id}</pre>
          <textarea
            aria-label="Signature from your wallet"
            value={walletSig}
            onChange={(e) => setWalletSig(e.target.value)}
            style={{ minHeight: 70 }}
          />
        </div>
      ) : null}
      {danger > 0 ? (
        <label className="row small note danger" style={{ fontWeight: 400, gap: 8, margin: 0 }}>
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />I have
          read the {danger} clause(s) marked dangerous.
        </label>
      ) : null}
      <button
        type="button"
        className="btn seal"
        disabled={busy || !ack || !shown}
        onClick={() => void go()}
      >
        {busy ? "Signing…" : key?.kind === "passkey" ? "Sign with my passkey" : "Sign"}
      </button>
      <p className="hint" style={{ margin: 0 }}>
        Your signature is then timestamped on Bitcoin through OpenTimestamps. It counts from the
        block that anchors it.
      </p>
      {error ? (
        <p role="alert" className="error" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
