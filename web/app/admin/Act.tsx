"use client";

/**
 * One owner act as a button: it asks first when the act is heavy, posts to /api/admin, says what
 * happened, and refreshes the page's numbers.
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { messageOf, post } from "@/lib/api";

export function Act({
  act,
  label,
  busyLabel = "Working…",
  confirm,
  tone = "plain",
  small = false,
}: {
  act: Record<string, unknown>;
  label: string;
  busyLabel?: string;
  /** Asked before acting; leave out for light acts. */
  confirm?: string;
  tone?: "plain" | "danger" | "primary";
  small?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  async function go() {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setSaid(null);
    try {
      const r = await post("/api/admin", act);
      const text =
        typeof r.data.said === "string" ? r.data.said : messageOf(r, "That didn't work.");
      setSaid({ ok: r.ok, text });
      router.refresh();
    } catch {
      setSaid({ ok: false, text: "Couldn't reach Cohold." });
    } finally {
      setBusy(false);
    }
  }
  const cls = `btn${tone === "danger" ? " danger" : tone === "primary" ? " primary" : ""}${small ? " small" : ""}`;
  return (
    <span className="act">
      <button
        type="button"
        className={cls}
        disabled={busy}
        aria-busy={busy}
        onClick={() => void go()}
      >
        {busy ? (
          <>
            <span className="spin" aria-hidden="true" />
            {busyLabel}
          </>
        ) : (
          label
        )}
      </button>
      {said ? (
        <span role="status" className={`act-said${said.ok ? "" : " bad"}`}>
          {said.text}
        </span>
      ) : null}
    </span>
  );
}
