"use client";

import Link from "next/link";
import { Seal } from "@/components/Seal";

/**
 * Shown when a page fails to render, most often because the database didn't answer in time. It says
 * what matters first (nothing signed is lost), offers the retry that usually works, and gives the
 * server's reference for the failure so it can be found in the logs.
 */
export default function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;
  return (
    <div className="narrow lost">
      <div className="lost-seal">
        <Seal hex="page-did-not-render" size={220} label="INTERRUPTED" className="dim" />
        <span className="stamp warn">Held</span>
      </div>
      <h1>This page didn&apos;t load</h1>
      <p className="lede">
        Cohold couldn&apos;t finish showing it. Nothing you signed is lost: every record is kept
        exactly as signed and anchored to Bitcoin. Trying again usually works.
      </p>
      <p className="row" style={{ justifyContent: "center" }}>
        <button type="button" className="btn primary" onClick={() => retry()}>
          Try again
        </button>
        <Link className="btn" href="/">
          Go home
        </Link>
      </p>
      {digest ? <p className="small muted">Reference {digest}</p> : null}
    </div>
  );
}
