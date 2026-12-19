"use client";

import type { RecordBody } from "@cohold/protocol";
import { useState } from "react";
import { fmt, short } from "@/components/format";
import { messageOf, post } from "@/lib/api";

interface Props {
  venture: string;
  head: string;
  tip: number;
  slug: string;
  seats: { address: string; name: string }[];
  holdings: { address: string; outstanding: number }[];
  keys: string[];
  onLeave: "cancel_unvested" | "keep_vesting";
}

/**
 * Three things that need no vote: a founder's signed update, a founder resigning, and moving what
 * a key holds to a new key. Each prepares the record and opens the signing page, which shows
 * exactly what will be signed and who else has to sign.
 */
export function Act(p: Props) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function prepare(body: RecordBody) {
    setBusy(true);
    setError(null);
    const r = await post("/api/records", { body });
    if (!r.ok) {
      setBusy(false);
      return setError(messageOf(r, "Couldn't prepare that record."));
    }
    // Stays busy while the page leaves for the signing page.
    window.location.assign(`/r/${String(r.data.id)}`);
  }

  return (
    <div className="stack">
      {error ? (
        <p className="note danger" role="alert">
          {error}
        </p>
      ) : null}
      {p.seats.length ? <Update {...p} busy={busy} prepare={prepare} /> : null}
      <Rekey {...p} busy={busy} prepare={prepare} />
      {p.seats.length ? <Resign {...p} busy={busy} prepare={prepare} /> : null}
    </div>
  );
}

type Step = Props & { busy: boolean; prepare: (b: RecordBody) => Promise<void> };

function Update(p: Step) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  return (
    <form
      className="card stack"
      aria-labelledby="update-h"
      onSubmit={(e) => {
        e.preventDefault();
        void p.prepare({
          cohold: 1,
          type: "update",
          venture: p.venture,
          title: title.trim(),
          text: text.trim(),
          height: p.tip,
        });
      }}
    >
      <h2 id="update-h">Post a signed update</h2>
      <p className="small muted" style={{ margin: 0 }}>
        Owners see it on the venture page, signed by you and dated by Bitcoin. It changes nothing in
        the register. Any one seated founder can sign it.
      </p>
      <div>
        <label htmlFor="u-title">Title</label>
        <input
          id="u-title"
          required
          maxLength={200}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor="u-text">What owners should know</label>
        <textarea
          id="u-text"
          required
          rows={8}
          maxLength={50_000}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <div>
        <button
          className="btn seal"
          type="submit"
          disabled={p.busy || !title.trim() || !text.trim()}
        >
          Review and sign
        </button>
      </div>
    </form>
  );
}

function Rekey(p: Step) {
  const owned = [
    ...new Set([...p.holdings.map((h) => h.address), ...p.seats.map((s) => s.address)]),
  ];
  const [from, setFrom] = useState(owned[0] ?? "");
  const others = p.keys.filter((k) => k !== from);
  const [picked, setTo] = useState(others[0] ?? "");
  // The key picked as "To" can't be the one now chosen as "From": fall back to the first other.
  const to = others.includes(picked) ? picked : (others[0] ?? "");
  const held = p.holdings.find((h) => h.address === from);
  const seat = p.seats.find((s) => s.address === from);
  if (!owned.length) return null;
  return (
    <form
      className="card stack"
      aria-labelledby="rekey-h"
      onSubmit={(e) => {
        e.preventDefault();
        void p.prepare({
          cohold: 1,
          type: "rekey",
          venture: p.venture,
          prev: p.head,
          height: p.tip,
          from,
          to: to.trim(),
        });
      }}
    >
      <h2 id="rekey-h">Move to a new key</h2>
      <p className="small muted" style={{ margin: 0 }}>
        Everything the old key holds here (shares, vesting and any founder seat) moves to the new
        key. Both keys sign, and so does the registrar, as the charter requires for any change of
        owner. Add the new key to your account first.
      </p>
      <div>
        <label htmlFor="rk-from">From</label>
        <select id="rk-from" value={from} onChange={(e) => setFrom(e.target.value)}>
          {owned.map((a) => (
            <option key={a} value={a}>
              {short(a, 10)}
            </option>
          ))}
        </select>
        <p className="small muted" style={{ margin: "4px 0 0" }}>
          {held ? `${fmt(held.outstanding)} shares` : "No shares"}
          {seat ? ` · ${seat.name}'s founder seat` : ""}
        </p>
      </div>
      <div>
        <label htmlFor="rk-to">To</label>
        {others.length ? (
          <select id="rk-to" value={to} onChange={(e) => setTo(e.target.value)}>
            {others.map((a) => (
              <option key={a} value={a}>
                {short(a, 10)}
              </option>
            ))}
          </select>
        ) : (
          <p className="small" style={{ margin: 0 }}>
            Your account has no other key yet. <a href="/key">Add one</a>, then come back.
          </p>
        )}
      </div>
      <div>
        <button className="btn" type="submit" disabled={p.busy || !others.length || !to}>
          Review and sign
        </button>
      </div>
    </form>
  );
}

function Resign(p: Step) {
  const [address, setAddress] = useState(p.seats[0]?.address ?? "");
  const [sure, setSure] = useState(false);
  return (
    <form
      className="card stack"
      aria-labelledby="resign-h"
      onSubmit={(e) => {
        e.preventDefault();
        void p.prepare({
          cohold: 1,
          type: "resign",
          venture: p.venture,
          prev: p.head,
          height: p.tip,
          address,
        });
      }}
    >
      <h2 id="resign-h">Resign a founder seat</h2>
      <p className="small muted" style={{ margin: 0 }}>
        Your seat ends when this is recorded. You keep every share that has vested.
        {p.onLeave === "cancel_unvested"
          ? " Under this charter, your shares that have not vested yet are cancelled."
          : " Under this charter, your unvested shares keep vesting on schedule."}
      </p>
      {p.seats.length > 1 ? (
        <div>
          <label htmlFor="rs-seat">Seat</label>
          <select id="rs-seat" value={address} onChange={(e) => setAddress(e.target.value)}>
            {p.seats.map((s) => (
              <option key={s.address} value={s.address}>
                {s.name} ({short(s.address, 8)})
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <label className="row" style={{ gap: 8, alignItems: "flex-start" }}>
        <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />
        <span>
          I understand that resigning can't be undone, except by a vote to appoint me again.
        </span>
      </label>
      <div>
        <button className="btn danger" type="submit" disabled={p.busy || !sure}>
          Review and sign
        </button>
      </div>
    </form>
  );
}
