"use client";

import { useState } from "react";

/** Text to paste somewhere else (an address, a command), with a button that copies it. */
export function Copy({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // No clipboard (an old browser, or permission refused): the text stays selectable.
    }
  }
  return (
    <div className="cx-copy">
      <code>{value}</code>
      <button type="button" className="btn primary" onClick={() => void copy()}>
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
    </div>
  );
}
