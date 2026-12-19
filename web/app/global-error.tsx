"use client";

import "./globals.css";
import "./system.css";
import "./pages.css";
import { Seal } from "@/components/Seal";

/**
 * Shown when the root layout itself fails, so it brings its own document and styles. It follows the
 * reader's system theme: the saved theme is set by the layout's script, which didn't run.
 */
export default function GlobalFailed({ error, retry }: { error: unknown; retry: () => void }) {
  const digest =
    error instanceof Error && "digest" in error && typeof error.digest === "string"
      ? error.digest
      : null;
  return (
    <html lang="en">
      <body>
        <title>Cohold didn't load</title>
        <main id="main">
          <div className="narrow lost">
            <div className="lost-seal">
              <Seal hex="page-did-not-render" size={220} label="INTERRUPTED" className="dim" />
              <span className="stamp warn">Held</span>
            </div>
            <h1>Cohold didn&apos;t load</h1>
            <p className="lede">
              Nothing you signed is lost: every record is kept exactly as signed and anchored to
              Bitcoin. Trying again usually works.
            </p>
            <p className="row" style={{ justifyContent: "center" }}>
              <button type="button" className="btn primary" onClick={() => retry()}>
                Try again
              </button>
              {/* A full load, not a client navigation: the app around this page is what failed. */}
              <a className="btn" href="/">
                Go home
              </a>
            </p>
            {digest ? <p className="small muted">Reference {digest}</p> : null}
          </div>
        </main>
      </body>
    </html>
  );
}
