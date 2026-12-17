"use client";

/**
 * Your assistant drafts, only your key signs: a short exchange in which an AI assistant connected
 * over MCP prepares a vote under the venture's charter, and the record sits unbound until the reader
 * presses "Sign with your passkey". Pressing it stamps the record; nothing is sent anywhere.
 */
import { useState } from "react";
import "./agent.css";

export function AgentDesk({
  venture,
  rule,
  glyph,
  id,
}: {
  venture: string;
  /** The charter's own sentence for an ordinary resolution. */
  rule: string;
  /** The rule drawn as a hundred votes, rendered on the server. */
  glyph: React.ReactNode;
  /** A record id to show; the demo's own proposal when there is one. */
  id: string;
}) {
  const [signed, setSigned] = useState(false);
  return (
    <div className={`agent${signed ? " signed" : ""}`}>
      <ol className="agent-talk" aria-label="A conversation with your assistant">
        <li className="you">
          <span className="who">You</span>
          Open a vote for {venture} to adopt the operating plan for 2027.
        </li>
        <li className="bot">
          <span className="who">Your assistant, through Cohold&apos;s MCP server</span>
          Prepared under your charter. {rule} It&apos;s waiting for your signature.
        </li>
      </ol>

      <div className="agent-rec">
        <div className="agent-rec-top">
          <span className="label">Proposal · {venture}</span>
          <span className={`stamp ${signed ? "" : "ink"}`} aria-live="polite">
            {signed ? "Signed" : "Not binding yet"}
          </span>
        </div>
        <p className="agent-title">Adopt the founders&apos; operating plan for 2027</p>
        <div className="agent-rule">
          {glyph}
          <span className="small muted">An ordinary resolution, counted by shares.</span>
        </div>
        <p className="mono agent-id">record {id.slice(0, 24)}…</p>
        {signed ? (
          <p className="agent-done">
            Signed with your key, on your device. It anchors in the next Bitcoin block, and the vote
            opens.{" "}
            <button type="button" className="btn ghost small" onClick={() => setSigned(false)}>
              Undo the demo
            </button>
          </p>
        ) : (
          <div className="agent-sign">
            <button type="button" className="btn seal big" onClick={() => setSigned(true)}>
              Sign with your passkey
            </button>
            <span className="small muted">A demo: nothing is signed or sent.</span>
          </div>
        )}
      </div>
    </div>
  );
}
