"use client";

import { useEffect, useRef, useState } from "react";
import { fmt, stamp } from "@/components/format";
import { Qr } from "@/components/Qr";
import { call, messageOf, post } from "@/lib/api";

export interface WireSupporter {
  id: string;
  name: string;
  source: "cosign" | "patron";
  kinds: string[];
  amount_sats: number | null;
  note: string;
  status: string;
  preimage: string | null;
  payment_hash: string | null;
  when: string;
}

interface Props {
  slug: string;
  name: string;
  lightning: string | null;
  supporters: WireSupporter[];
  cosign: { slug: string; title: string; goal: number | null; settled: number | null } | null;
  founder: boolean;
  unconfirmed: WireSupporter[];
}

const PRESETS = [1_000, 5_000, 21_000, 100_000];

interface Gift {
  id: string;
  invoice: string | null;
  amount: number;
  provable: boolean;
  status: string;
  preimage: string | null;
  payment_hash: string | null;
}

declare global {
  interface Window {
    webln?: { enable(): Promise<void>; sendPayment(pr: string): Promise<{ preimage: string }> };
  }
}

/**
 * Backing without owning. A gift goes from the backer's wallet straight to the founders' own
 * Lightning provider; Cohold shows the invoice and, when the provider proves it, the payment.
 */
export function Backing(p: Props) {
  return (
    <section aria-labelledby="back-h" id="back">
      <header>
        <span className="idx">09</span>
        <h2 id="back-h">Back {p.name}</h2>
        <p>
          A gift, not an investment: it buys no shares, no votes and no claim on the venture. It
          goes straight to the founders&apos; Lightning wallet. Cohold never holds it.
        </p>
      </header>
      <div className="stack">
        {p.lightning ? (
          <GiftForm slug={p.slug} />
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            {p.name} takes no gifts yet.
          </p>
        )}
        <Supporters list={p.supporters} cosign={p.cosign} />
        {p.founder ? <FounderTools {...p} /> : null}
      </div>
    </section>
  );
}

function GiftForm({ slug }: { slug: string }) {
  const [amount, setAmount] = useState(5_000);
  const [custom, setCustom] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gift, setGift] = useState<Gift | null>(null);

  const sats = custom ? Number(custom.replace(/[^0-9]/g, "")) : amount;

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const a = await post(`/api/ventures/${slug}/backings`, { amount_sats: sats, name, note });
    setBusy(false);
    if (!a.ok) return setError(messageOf(a, "Could not get an invoice. Try again."));
    setGift({
      id: String(a.data.id),
      invoice: String(a.data.invoice),
      amount: sats,
      provable: a.data.provable === true,
      status: "open",
      preimage: null,
      payment_hash: null,
    });
  }

  if (gift) return <Invoice gift={gift} onChange={setGift} onDone={() => setGift(null)} />;
  return (
    <form className="stack" onSubmit={start}>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="small" style={{ marginBottom: 6 }}>
          Amount in sats
        </legend>
        <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          {PRESETS.map((n) => (
            <button
              key={n}
              type="button"
              className={`btn small${!custom && amount === n ? " primary" : ""}`}
              aria-pressed={!custom && amount === n}
              onClick={() => {
                setAmount(n);
                setCustom("");
              }}
            >
              {fmt(n)}
            </button>
          ))}
          <label className="sr-only" htmlFor="gift-custom">
            Another amount in sats
          </label>
          <input
            id="gift-custom"
            inputMode="numeric"
            placeholder="Other"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            style={{ width: 110 }}
          />
        </div>
      </fieldset>
      <div className="grid two" style={{ gap: 12 }}>
        <div>
          <label htmlFor="gift-name">Your name on the patron list (optional)</label>
          <input
            id="gift-name"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="gift-note">A note to the founders (optional)</label>
          <input
            id="gift-note"
            maxLength={140}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      </div>
      {error ? (
        <p className="note danger small" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
      <div>
        <button className="btn primary" type="submit" disabled={busy || !(sats >= 1)}>
          {busy ? "Asking the founders' wallet…" : `Give ${fmt(sats || 0)} sats`}
        </button>
      </div>
    </form>
  );
}

function Invoice({
  gift,
  onChange,
  onDone,
}: {
  gift: Gift;
  onChange: (g: Gift) => void;
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [webln, setWebln] = useState(false);
  const [note, setNote] = useState("");
  const latest = useRef(gift);
  latest.current = gift;

  useEffect(() => setWebln(typeof window !== "undefined" && !!window.webln), []);

  // Ask Cohold, which asks the founders' provider, until the gift is paid or the invoice expires.
  // A failed ask is asked again; coming back to the page (from a wallet app) asks at once.
  useEffect(() => {
    if (gift.status !== "open") return;
    let stop = false;
    let asking = false;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      if (stop || asking) return;
      clearTimeout(timer);
      asking = true;
      tries += 1;
      const a = await call("GET", `/api/backings/${gift.id}`);
      asking = false;
      if (stop) return;
      if (a.ok && a.data.status !== "open") {
        onChange({
          ...latest.current,
          status: String(a.data.status),
          preimage: typeof a.data.preimage === "string" ? a.data.preimage : null,
          payment_hash: typeof a.data.payment_hash === "string" ? a.data.payment_hash : null,
        });
        return;
      }
      if (gift.provable || tries < 3) timer = setTimeout(tick, tries < 40 ? 3000 : 10_000);
    };
    const back = () => {
      if (document.visibilityState === "visible") void tick();
    };
    timer = setTimeout(tick, 3000);
    document.addEventListener("visibilitychange", back);
    return () => {
      stop = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [gift.id, gift.status, gift.provable, onChange]);

  if (gift.status === "paid" || gift.status === "received") {
    return (
      <div className="note ok stack small" role="status">
        <p style={{ margin: 0 }}>
          <strong>Paid: {fmt(gift.amount)} sats.</strong> Thank you.
        </p>
        {gift.preimage ? (
          <p style={{ margin: 0 }}>
            Your receipt: the preimage <span className="hash">{gift.preimage}</span>, which hashes
            to the invoice&apos;s payment hash <span className="hash">{gift.payment_hash}</span>.
            Your wallet shows the same preimage.
          </p>
        ) : null}
        <div>
          <button type="button" className="btn small" onClick={onDone}>
            Give again
          </button>
        </div>
      </div>
    );
  }
  if (gift.status === "expired" || !gift.invoice) {
    return (
      <div className="note warn small stack">
        <p style={{ margin: 0 }}>This invoice expired before it was paid. Nothing was sent.</p>
        <div>
          <button type="button" className="btn small" onClick={onDone}>
            Start again
          </button>
        </div>
      </div>
    );
  }
  const pr = gift.invoice;
  return (
    <div className="stack">
      <div className="row" style={{ alignItems: "flex-start", flexWrap: "wrap", gap: 20 }}>
        <a href={`lightning:${pr}`} aria-label="Open this invoice in your Lightning wallet">
          <Qr
            text={`LIGHTNING:${pr.toUpperCase()}`}
            label={`Lightning invoice for ${fmt(gift.amount)} sats`}
          />
        </a>
        <div className="stack small" style={{ flex: "1 1 220px", minWidth: 0 }}>
          <p style={{ margin: 0 }}>
            Scan with any Lightning wallet, or open it on this device. {fmt(gift.amount)} sats.
          </p>
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            <a className="btn seal small" href={`lightning:${pr}`}>
              Open in wallet
            </a>
            <button
              type="button"
              className="btn small"
              onClick={async () => {
                await navigator.clipboard.writeText(pr);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy invoice"}
            </button>
            {webln ? (
              <button
                type="button"
                className="btn small"
                onClick={async () => {
                  try {
                    await window.webln?.enable();
                    await window.webln?.sendPayment(pr);
                    setNote("Sent. Waiting for the founders' wallet to confirm…");
                  } catch {
                    setNote(
                      "Your browser wallet did not pay. You can still scan or copy the invoice.",
                    );
                  }
                }}
              >
                Pay with browser wallet
              </button>
            ) : null}
          </div>
          <p className="muted" style={{ margin: 0 }} aria-live="polite">
            {note ||
              (gift.provable
                ? "Waiting for payment. This page updates when the founders' wallet confirms it."
                : "The founders' wallet can't confirm payments to Cohold. Once it arrives, a founder marks it received.")}
          </p>
          <details>
            <summary>Show the invoice text</summary>
            <p className="hash" style={{ marginTop: 8 }}>
              {pr}
            </p>
          </details>
          <div>
            <button type="button" className="btn ghost small" onClick={onDone}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function badge(s: WireSupporter): { text: string; tone: string; title: string } {
  if (s.source === "cosign") {
    const k = s.kinds.length ? s.kinds.join(", ") : "cosigned";
    return { text: `Cosign: ${k}`, tone: "", title: "Imported from OC Cosign, as Cosign shows it" };
  }
  if (s.status === "paid") {
    return {
      text: "paid",
      tone: "ok",
      title: `The founders' Lightning provider reported it paid. The backer's wallet holds the receipt: preimage ${s.preimage ?? ""}, which hashes to payment hash ${s.payment_hash ?? ""}`,
    };
  }
  return { text: "founders confirm", tone: "warn", title: "A founder says this gift arrived" };
}

function Supporters({ list, cosign }: { list: WireSupporter[]; cosign: Props["cosign"] }) {
  const patrons = list.filter((s) => s.source === "patron");
  const total = patrons.reduce((n, s) => n + (s.amount_sats ?? 0), 0);
  if (list.length === 0 && !cosign) return null;
  return (
    <div className="stack">
      <h3 style={{ margin: 0 }}>Patrons and supporters</h3>
      <p className="small muted" style={{ margin: 0 }}>
        {patrons.length
          ? `${fmt(patrons.length)} gift${patrons.length === 1 ? "" : "s"}, ${fmt(total)} sats.`
          : "No gifts yet."}
        {cosign ? (
          <>
            {" "}
            Supporters from{" "}
            <a href={`https://cosign.ochk.io/projects/${cosign.slug}`} rel="noopener">
              {cosign.title} on Cosign
            </a>
            {cosign.settled !== null ? `, which shows ${fmt(cosign.settled)} sats received` : ""}.
          </>
        ) : null}
      </p>
      {list.length ? (
        <ul className="plain stack small" style={{ margin: 0, padding: 0, listStyle: "none" }}>
          {list.map((s) => {
            const b = badge(s);
            return (
              <li key={s.id} className="row" style={{ flexWrap: "wrap", gap: 8 }}>
                <strong>{s.name}</strong>
                {s.amount_sats !== null ? <span>{fmt(s.amount_sats)} sats</span> : null}
                <span className={`pill ${b.tone}`} title={b.title}>
                  {b.text}
                </span>
                {s.note && s.source === "patron" ? <span className="muted">“{s.note}”</span> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

function FounderTools(p: Props) {
  const [address, setAddress] = useState(p.lightning ?? "");
  const [cosignUrl, setCosignUrl] = useState(
    p.cosign ? `https://cosign.ochk.io/projects/${p.cosign.slug}` : "",
  );
  const [msg, setMsg] = useState<{ tone: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(fn: () => Promise<{ ok: boolean; text: string }>) {
    setBusy(true);
    setMsg(null);
    const r = await fn();
    setBusy(false);
    setMsg({ tone: r.ok ? "ok" : "danger", text: r.text });
    if (r.ok) setTimeout(() => window.location.reload(), 900);
  }

  return (
    <details className="stack">
      <summary>Founder tools</summary>
      <form
        className="stack"
        style={{ marginTop: 12 }}
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const a = await call("PUT", `/api/ventures/${p.slug}/lightning`, { address });
            return {
              ok: a.ok,
              text: a.ok ? "Saved. Gifts now go there." : messageOf(a, "Could not save."),
            };
          });
        }}
      >
        <div>
          <label htmlFor="ln-address">Lightning address gifts go to</label>
          <input
            id="ln-address"
            placeholder="founders@yourwallet.com"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
          />
          <p className="small muted" style={{ margin: "4px 0 0" }}>
            Cohold checks it takes payments. Use a provider that supports payment verification
            (LUD-21) so gifts show as paid the moment they settle.
          </p>
        </div>
        <div>
          <button className="btn small" type="submit" disabled={busy}>
            Save address
          </button>
        </div>
      </form>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const a = await post(`/api/ventures/${p.slug}/cosign`, { url: cosignUrl });
            return {
              ok: a.ok,
              text: a.ok
                ? `Imported ${String(a.data.imported)} supporter(s) from ${String(a.data.title)}.`
                : messageOf(a, "Could not import."),
            };
          });
        }}
      >
        <div>
          <label htmlFor="cosign-url">Import supporters from an OC Cosign project</label>
          <input
            id="cosign-url"
            placeholder="https://cosign.ochk.io/projects/…"
            value={cosignUrl}
            onChange={(e) => setCosignUrl(e.target.value)}
          />
          <p className="small muted" style={{ margin: "4px 0 0" }}>
            To show the project is yours, first mention this venture&apos;s link on it (in its
            traction, its ask or an update).
          </p>
        </div>
        <div>
          <button className="btn small" type="submit" disabled={busy || !cosignUrl}>
            Import
          </button>
        </div>
      </form>
      {p.unconfirmed.length ? (
        <div className="stack small">
          <p style={{ margin: 0 }}>
            Gifts your wallet can&apos;t confirm to Cohold. Mark one received only once you see it
            arrive.
          </p>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {p.unconfirmed.map((s) => (
              <li key={s.id}>
                {s.name}, {fmt(s.amount_sats ?? 0)} sats, {stamp(s.when)}{" "}
                <button
                  type="button"
                  className="btn ghost small"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const a = await post(`/api/backings/${s.id}/received`, { venture: p.slug });
                      return {
                        ok: a.ok,
                        text: a.ok ? "Marked received." : messageOf(a, "Could not mark it."),
                      };
                    })
                  }
                >
                  Mark received
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {msg ? (
        <p className={`note ${msg.tone} small`} role="status" style={{ margin: 0 }}>
          {msg.text}
        </p>
      ) : null}
    </details>
  );
}
