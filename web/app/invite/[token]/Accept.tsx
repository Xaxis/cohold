"use client";

import { useState } from "react";
import { messageOf, post } from "@/lib/api";

export function Accept({ token, addresses }: { token: string; addresses: string[] }) {
  const [address, setAddress] = useState(addresses[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="stack">
      {addresses.length > 1 ? (
        <select aria-label="Sign with" value={address} onChange={(e) => setAddress(e.target.value)}>
          {addresses.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      ) : (
        <p className="small" style={{ margin: 0 }}>
          You&apos;ll sign with <span className="hash">{address}</span>
        </p>
      )}
      <button
        type="button"
        className="btn primary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await post("/api/invites/accept", { token, address });
          if (r.ok) return window.location.assign(`/drafts/${String(r.data.draft)}`);
          setBusy(false);
          setError(messageOf(r, "Couldn't accept."));
        }}
      >
        Join as a co-founder
      </button>
      <p className="hint" style={{ margin: 0 }}>
        Joining signs nothing. You sign the charter later, once you&apos;ve read the final words.
      </p>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
