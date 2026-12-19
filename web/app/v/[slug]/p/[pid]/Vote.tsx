"use client";

import type { BallotBody, IssueBody, ResolutionBody } from "@cohold/protocol";
import { useState } from "react";
import { messageOf, post } from "@/lib/api";

/** Makes the ballot or resolution record, then sends the person to sign it. */
export function Vote({
  venture,
  proposal,
  voters,
  resolution,
  open,
  carryOut,
}: {
  venture: string;
  proposal: string;
  voters: { address: string; name: string; weight: string }[];
  resolution: ResolutionBody | null;
  open: boolean;
  carryOut: IssueBody | null;
}) {
  const [voter, setVoter] = useState(voters[0]?.address ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function make(body: BallotBody | ResolutionBody | IssueBody) {
    setBusy(true);
    setError(null);
    const r = await post("/api/records", { body });
    if (!r.ok) {
      setBusy(false);
      return setError(messageOf(r, "Couldn't prepare that."));
    }
    // Stays busy while the page leaves for the signing page.
    window.location.assign(`/r/${String(r.data.id)}`);
  }

  const ballot = (choice: BallotBody["choice"]) =>
    void make({ cohold: 1, type: "ballot", venture, proposal, voter, choice });

  return (
    <div className="stack">
      {open && voters.length ? (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Your vote</h2>
          {voters.length > 1 ? (
            <select aria-label="Vote as" value={voter} onChange={(e) => setVoter(e.target.value)}>
              {voters.map((v) => (
                <option key={v.address} value={v.address}>
                  {v.name} · {v.weight}
                </option>
              ))}
            </select>
          ) : (
            <p className="small" style={{ margin: 0 }}>
              As {voters[0]?.name}, with {voters[0]?.weight}.
            </p>
          )}
          <div className="row">
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              onClick={() => ballot("yes")}
            >
              Yes
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => ballot("no")}>
              No
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={busy}
              onClick={() => ballot("abstain")}
            >
              Abstain
            </button>
          </div>
          <p className="hint" style={{ margin: 0 }}>
            You review the ballot before signing it. It counts once Bitcoin anchors it before the
            close, which takes an hour or two, so don&apos;t leave it to the last block. If you vote
            twice, the ballot Bitcoin anchored first counts; if both land in the same block, the one
            with the lower record id does. To be sure which counts, vote once.
          </p>
        </section>
      ) : null}
      {resolution ? (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Record the result</h2>
          <p className="small" style={{ margin: 0 }}>
            {resolution.basis === "consent"
              ? "The yes votes already carry this vote. Anyone can record that now, and it takes effect."
              : "The vote has closed. Anyone can record the count; the register checks it."}
          </p>
          <button
            type="button"
            className="btn seal"
            disabled={busy}
            onClick={() => void make(resolution)}
          >
            Record: {resolution.tally.passed ? "passed" : "did not pass"}
          </button>
        </section>
      ) : null}
      {carryOut ? (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Issue the shares</h2>
          <p className="small" style={{ margin: 0 }}>
            The owners approved this issue. The registrar records it, and each new holder signs to
            accept their shares.
          </p>
          <button
            type="button"
            className="btn seal"
            disabled={busy}
            onClick={() => void make(carryOut)}
          >
            Prepare the issue
          </button>
        </section>
      ) : null}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
