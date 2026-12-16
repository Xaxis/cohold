"use client";

import { useState } from "react";
import { messageOf, post } from "@/lib/api";

export function StartVenture({ className = "btn primary" }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await post("/api/drafts");
          if (r.ok) return window.location.assign(`/drafts/${String(r.data.id)}`);
          setBusy(false);
          setError(messageOf(r, "Couldn't start a draft."));
        }}
      >
        {busy ? "Starting…" : "Start a venture"}
      </button>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
    </>
  );
}
