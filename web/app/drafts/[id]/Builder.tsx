"use client";

import { BLOCKS_PER_MONTH, BLOCKS_PER_YEAR, type Charter, lint } from "@cohold/protocol";
import { useEffect, useMemo, useRef, useState } from "react";
import { Certificate } from "@/components/Certificate";
import { CharterEditor, Num, Span } from "@/components/CharterEditor";
import { CharterText } from "@/components/CharterText";
import { fmt } from "@/components/format";
import { call, messageOf, post } from "@/lib/api";
import {
  type DraftData,
  type DraftFounder,
  draftProblems,
  STANDARD_VESTING,
  TAGLINE_MAX,
} from "@/lib/draft";

interface Props {
  id: string;
  initial: DraftData;
  status: string;
  recordId: string | null;
  me: { personId: string; addresses: string[] };
  owner: boolean;
}

export function Builder({ id, initial, status: initialStatus, recordId, me, owner }: Props) {
  const [d, setD] = useState<DraftData>(initial);
  const [status, setStatus] = useState(initialStatus);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "error">("saved");
  const [error, setError] = useState<string | null>(null);
  const [inviteFor, setInviteFor] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [invited, setInvited] = useState<{ link: string; mailed: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  /** The draft as the server last answered it. */
  const stored = useRef(JSON.stringify(initial));
  /** The draft last sent, answered or not: the server will hold this once its saves are done. */
  const sent = useRef(stored.current);
  /** The draft on screen now: a save that answers after a newer edit doesn't claim "Saved". */
  const latest = useRef(stored.current);
  /** Saves go one at a time, in order, so the last one sent is the one the server keeps. */
  const queue = useRef<Promise<void>>(Promise.resolve());

  const c = d.charter;
  const setC = (f: (c: Charter) => Charter) =>
    setD((x) => ({ ...x, charter: f(structuredClone(x.charter)) }));
  const setF = (key: string, f: (x: DraftFounder) => DraftFounder) =>
    setD((x) => ({ ...x, founders: x.founders.map((y) => (y.key === key ? f(y) : y)) }));

  // Compared with what was sent rather than skipping a first run: effects can run more than once
  // (React's strict mode runs them twice), and a save of an unchanged draft unlocks it. Compared
  // with what was sent, not what was answered: an edit undone while its save is on the way must be
  // sent again, or the server keeps the edit the screen no longer shows.
  useEffect(() => {
    if (!owner) return;
    const json = JSON.stringify(d);
    latest.current = json;
    if (json === sent.current) {
      if (json === stored.current) setSaving("saved");
      return;
    }
    setSaving("saving");
    const t = setTimeout(() => {
      sent.current = json;
      queue.current = queue.current.then(async () => {
        const r = await call("PUT", `/api/drafts/${id}`, { data: JSON.parse(json) });
        if (!r.ok) {
          // The server kept what it had: sending this again is a change worth sending.
          if (sent.current === json) sent.current = stored.current;
          if (latest.current !== json) return;
          setSaving("error");
          setError(messageOf(r, "Couldn't save."));
          return;
        }
        // Take in what only the server knows, such as a founder who joined meanwhile and their key.
        const server = r.data.data as DraftData | undefined;
        const now = server ? JSON.stringify(server) : json;
        stored.current = now;
        if (sent.current === json) sent.current = now;
        setStatus(String(r.data.status));
        if (latest.current !== json) return; // a newer edit is already on its way
        latest.current = now;
        setError(null);
        if (server && now !== json) setD(server);
        setSaving("saved");
      });
    }, 700);
    return () => clearTimeout(t);
  }, [d, id, owner]);

  // A co-founder accepting changes the draft on the server; while anyone is still invited, look
  // again when the owner comes back to this tab, so Lock opens without a reload.
  const waitingOn = d.founders.some((f) => f.email && !f.person_id);
  useEffect(() => {
    if (!owner || !waitingOn) return;
    const look = async () => {
      // Only while nothing is waiting to be saved or on its way: never over the owner's own edits.
      const idle = () => latest.current === stored.current && sent.current === stored.current;
      if (document.visibilityState !== "visible" || !idle()) return;
      const r = await call("GET", `/api/drafts/${id}`);
      const server = r.ok ? (r.data.data as DraftData | undefined) : undefined;
      if (!server || !idle()) return;
      const json = JSON.stringify(server);
      if (json === stored.current) return;
      stored.current = json;
      sent.current = json;
      latest.current = json;
      setD(server);
      setStatus(String(r.data.status));
    };
    document.addEventListener("visibilitychange", look);
    const every = setInterval(() => void look(), 20_000);
    return () => {
      document.removeEventListener("visibilitychange", look);
      clearInterval(every);
    };
  }, [id, owner, waitingOn]);

  const total = d.founders.reduce((n, f) => n + f.shares, 0);
  const findings = useMemo(
    () =>
      lint(d.charter, {
        founderVotes: total,
        totalVotes: total,
        founders: d.founders.length,
        holders: d.founders.length,
      }),
    [d.charter, total, d.founders.length],
  );
  const problems = draftProblems(d);

  async function invite(key: string) {
    setError(null);
    setInvited(null);
    setSending(true);
    const r = await post(`/api/drafts/${id}/invite`, { founder: key, email: inviteEmail });
    setSending(false);
    if (!r.ok) return setError(messageOf(r, "Couldn't invite."));
    // The server stored the email on the draft too: count it as stored, not as an edit to save.
    const email = inviteEmail.trim().toLowerCase();
    const next = { ...d, founders: d.founders.map((f) => (f.key === key ? { ...f, email } : f)) };
    if (latest.current === stored.current && sent.current === stored.current) {
      stored.current = JSON.stringify(next);
      sent.current = stored.current;
    }
    setD(next);
    setInvited({ link: String(r.data.link), mailed: r.data.mailed === true });
  }

  async function freeze() {
    setBusy(true);
    setError(null);
    const r = await post(`/api/drafts/${id}/freeze`);
    if (!r.ok) {
      setBusy(false);
      return setError(messageOf(r, "Couldn't lock the charter."));
    }
    // Stays busy: the page is leaving for the signing page.
    window.location.assign(`/r/${String(r.data.record)}`);
  }

  const disabled = !owner;
  return (
    <div className="grid side" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)" }}>
      <div className="stack">
        <div className="spread">
          <h1 style={{ margin: 0 }}>{d.name.trim() || "New venture"}</h1>
          <span
            className={`pill ${saving === "error" ? "danger" : saving === "saved" ? "ok" : ""}`}
            aria-live="polite"
          >
            {!owner
              ? "View only"
              : saving === "saving"
                ? "Saving…"
                : saving === "error"
                  ? "Not saved"
                  : "Saved"}
          </span>
        </div>
        {status === "signing" && recordId ? (
          <p className="note seal">
            This charter is locked for signing. <a href={`/r/${recordId}`}>Review and sign it</a>.
            Any change here unlocks it, and signatures already given no longer count.
          </p>
        ) : null}

        <fieldset
          disabled={disabled}
          className="stack"
          style={{ border: 0, padding: 0, margin: 0 }}
        >
          <section className="card stack">
            <h2>The venture</h2>
            <div className="field">
              <label htmlFor="vname">Name</label>
              <input
                id="vname"
                value={d.name}
                onChange={(e) => setD({ ...d, name: e.target.value })}
                placeholder="Acme Labs"
              />
            </div>
            <div className="field">
              <label htmlFor="vtag">One line about it</label>
              <input
                id="vtag"
                value={d.tagline}
                maxLength={TAGLINE_MAX}
                onChange={(e) => setD({ ...d, tagline: e.target.value })}
              />
            </div>
            <details>
              <summary>Legal entity {d.entity ? `· ${d.entity.legal_name}` : "· not yet"}</summary>
              {d.entity ? (
                <div className="fields">
                  <div>
                    <label htmlFor="ename">Legal name</label>
                    <input
                      id="ename"
                      value={d.entity.legal_name}
                      onChange={(e) =>
                        setD({
                          ...d,
                          entity: {
                            ...(d.entity as NonNullable<DraftData["entity"]>),
                            legal_name: e.target.value,
                          },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label htmlFor="ejur">Jurisdiction</label>
                    <input
                      id="ejur"
                      value={d.entity.jurisdiction}
                      placeholder="Delaware, US"
                      onChange={(e) =>
                        setD({
                          ...d,
                          entity: {
                            ...(d.entity as NonNullable<DraftData["entity"]>),
                            jurisdiction: e.target.value,
                          },
                        })
                      }
                    />
                  </div>
                  <div>
                    <label htmlFor="eform">Form</label>
                    <select
                      id="eform"
                      value={d.entity.form}
                      onChange={(e) =>
                        setD({
                          ...d,
                          entity: {
                            ...(d.entity as NonNullable<DraftData["entity"]>),
                            form: e.target.value as NonNullable<DraftData["entity"]>["form"],
                          },
                        })
                      }
                    >
                      <option value="c_corp">Corporation</option>
                      <option value="llc">LLC</option>
                      <option value="duna">DUNA</option>
                      <option value="dao_llc">DAO LLC</option>
                      <option value="foundation">Foundation</option>
                      <option value="cooperative">Cooperative</option>
                      <option value="other">Other</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ereg">Registration number</label>
                    <input
                      id="ereg"
                      value={d.entity.registration}
                      onChange={(e) =>
                        setD({
                          ...d,
                          entity: {
                            ...(d.entity as NonNullable<DraftData["entity"]>),
                            registration: e.target.value,
                          },
                        })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="btn small ghost"
                    onClick={() => setD({ ...d, entity: null })}
                  >
                    No entity yet
                  </button>
                </div>
              ) : (
                <div className="stack">
                  <p className="small muted" style={{ margin: 0 }}>
                    Shares are legal ownership only once a real entity issues them. You can sign the
                    charter first and add the entity by amendment.
                  </p>
                  <button
                    type="button"
                    className="btn small"
                    onClick={() =>
                      setD({
                        ...d,
                        entity: {
                          legal_name: d.name,
                          jurisdiction: "",
                          form: "c_corp",
                          registration: "",
                          documents: [],
                        },
                      })
                    }
                  >
                    Add the legal entity
                  </button>
                </div>
              )}
            </details>
          </section>

          <section className="card stack">
            <h2>Founders and their shares</h2>
            {d.founders.map((f, i) => (
              <fieldset
                key={f.key}
                aria-label={`Founder ${String(i + 1)}`}
                className="stack"
                style={{
                  border: 0,
                  margin: 0,
                  padding: 0,
                  minWidth: 0,
                  borderTop: i ? "1px solid var(--rule)" : 0,
                  paddingTop: i ? 16 : 0,
                }}
              >
                <div className="fields">
                  <div>
                    <label htmlFor={`fn-${f.key}`}>Name</label>
                    <input
                      id={`fn-${f.key}`}
                      value={f.name}
                      onChange={(e) => setF(f.key, (x) => ({ ...x, name: e.target.value }))}
                    />
                  </div>
                  <div>
                    <label htmlFor={`fr-${f.key}`}>Role</label>
                    <input
                      id={`fr-${f.key}`}
                      value={f.role}
                      onChange={(e) => setF(f.key, (x) => ({ ...x, role: e.target.value }))}
                    />
                  </div>
                  <Num
                    id={`fs-${f.key}`}
                    label="Shares"
                    value={f.shares}
                    onChange={(n) => setF(f.key, (x) => ({ ...x, shares: n }))}
                    hint={
                      total
                        ? `${f.shares.toLocaleString("en-US")} shares, ${((f.shares / total) * 100).toFixed(1)}% of founder shares`
                        : undefined
                    }
                  />
                  <div>
                    <label htmlFor={`fv-${f.key}`}>Vesting</label>
                    <select
                      id={`fv-${f.key}`}
                      value={
                        f.vesting
                          ? f.vesting.duration_blocks === STANDARD_VESTING.duration_blocks &&
                            f.vesting.cliff_blocks === STANDARD_VESTING.cliff_blocks
                            ? "std"
                            : "custom"
                          : "none"
                      }
                      onChange={(e) =>
                        setF(f.key, (x) => ({
                          ...x,
                          vesting:
                            e.target.value === "none"
                              ? null
                              : e.target.value === "std"
                                ? { ...STANDARD_VESTING }
                                : {
                                    cliff_blocks: 26_280,
                                    duration_blocks: 3 * BLOCKS_PER_YEAR,
                                    period_blocks: BLOCKS_PER_MONTH,
                                  },
                        }))
                      }
                    >
                      <option value="std">4 years, 1-year cliff, monthly</option>
                      <option value="custom">Custom</option>
                      <option value="none">Fully vested now</option>
                    </select>
                  </div>
                </div>
                {f.vesting &&
                !(
                  f.vesting.duration_blocks === STANDARD_VESTING.duration_blocks &&
                  f.vesting.cliff_blocks === STANDARD_VESTING.cliff_blocks
                ) ? (
                  <div className="fields">
                    <Span
                      id={`vd-${f.key}`}
                      label="Vests over"
                      blocks={f.vesting.duration_blocks}
                      onChange={(b) =>
                        setF(f.key, (x) => ({
                          ...x,
                          vesting: {
                            ...(x.vesting as NonNullable<DraftFounder["vesting"]>),
                            duration_blocks: b,
                          },
                        }))
                      }
                    />
                    <Span
                      id={`vc-${f.key}`}
                      label="Cliff"
                      blocks={f.vesting.cliff_blocks}
                      onChange={(b) =>
                        setF(f.key, (x) => ({
                          ...x,
                          vesting: {
                            ...(x.vesting as NonNullable<DraftFounder["vesting"]>),
                            cliff_blocks: b,
                          },
                        }))
                      }
                    />
                    <Span
                      id={`vp-${f.key}`}
                      label="Vests every"
                      blocks={f.vesting.period_blocks}
                      units={["days", "weeks", "months"]}
                      onChange={(b) =>
                        setF(f.key, (x) => ({
                          ...x,
                          vesting: {
                            ...(x.vesting as NonNullable<DraftFounder["vesting"]>),
                            period_blocks: Math.max(1, b),
                          },
                        }))
                      }
                    />
                  </div>
                ) : null}
                <div className="spread small">
                  <span>
                    {f.address ? (
                      <>
                        <span className="pill ok">key</span>{" "}
                        <span className="hash">{f.address}</span>
                        {f.person_id === me.personId ? " (you)" : null}
                      </>
                    ) : f.person_id === me.personId ? (
                      <a href={`/key?next=/drafts/${id}`}>Make your signing key</a>
                    ) : f.email ? (
                      <span className="pill warn">invited {f.email}: waiting</span>
                    ) : (
                      <span className="muted">Not invited yet</span>
                    )}
                  </span>
                  <span className="row">
                    {f.person_id !== me.personId && !f.person_id ? (
                      <button
                        type="button"
                        className="btn small"
                        onClick={() => {
                          setInviteFor(f.key);
                          setInviteEmail(f.email ?? "");
                          setInvited(null);
                        }}
                      >
                        {f.email ? "Invite again" : "Invite"}
                      </button>
                    ) : null}
                    {d.founders.length > 1 && f.person_id !== me.personId ? (
                      <button
                        type="button"
                        className="btn small ghost"
                        onClick={() =>
                          setD({ ...d, founders: d.founders.filter((x) => x.key !== f.key) })
                        }
                      >
                        Remove
                      </button>
                    ) : null}
                  </span>
                </div>
                {inviteFor === f.key ? (
                  <div className="stack fade">
                    <div className="row" style={{ flexWrap: "nowrap" }}>
                      <input
                        type="email"
                        aria-label="Their email"
                        placeholder="their@email.com"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn primary"
                        disabled={sending}
                        onClick={() => void invite(f.key)}
                      >
                        {sending ? "Sending…" : "Send invite"}
                      </button>
                    </div>
                    {invited ? (
                      <p
                        className={`small note ${invited.mailed ? "ok" : "warn"}`}
                        role="status"
                        style={{ margin: 0 }}
                      >
                        {invited.mailed
                          ? "Invited by email. You can also send them this link: "
                          : "The invitation email didn't go out. Send them this link yourself: "}
                        <span className="hash">{invited.link}</span>
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </fieldset>
            ))}
            <button
              type="button"
              className="btn"
              onClick={() =>
                setD({
                  ...d,
                  founders: [
                    ...d.founders,
                    {
                      key: `f${String(Date.now())}`,
                      name: "",
                      role: "Founder",
                      email: null,
                      person_id: null,
                      address: null,
                      shares: 4_000_000,
                      vesting: { ...STANDARD_VESTING },
                    },
                  ],
                })
              }
            >
              Add a co-founder
            </button>
            <div className="fields">
              <Num
                id="auth"
                label={`Authorized ${c.classes[0]?.name ?? "shares"}`}
                value={c.classes[0]?.authorized ?? 0}
                onChange={(n) =>
                  setC((x) => {
                    if (x.classes[0]) x.classes[0].authorized = n;
                    return x;
                  })
                }
                hint={`${fmt(total)} issued to founders at formation`}
              />
            </div>
          </section>

          <CharterEditor charter={c} onChange={(next) => setD((x) => ({ ...x, charter: next }))} />
        </fieldset>
      </div>

      <aside
        className="stack"
        style={{ position: "sticky", top: 84, maxHeight: "calc(100vh - 100px)", overflowY: "auto" }}
        aria-label="The charter as it reads"
      >
        <section className="card stack">
          <div className="spread">
            <h2 style={{ margin: 0 }}>Ready to sign?</h2>
            <span className={`pill ${problems.length ? "warn" : "ok"}`}>
              {problems.length ? `${String(problems.length)} to fix` : "Ready"}
            </span>
          </div>
          {problems.length ? (
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : (
            <p className="small" style={{ margin: 0 }}>
              Locking freezes these exact words. Each founder then reviews and signs them with their
              own key. Nothing binds anyone until every founder has signed.
            </p>
          )}
          {findings.filter((f) => f.level === "danger").length ? (
            <p className="note danger small" style={{ margin: 0 }}>
              {findings.filter((f) => f.level === "danger").length} clause(s) are marked dangerous
              below. Founders will see these when they sign.
            </p>
          ) : null}
          {owner && status === "signing" && recordId ? (
            <a className="btn seal" href={`/r/${recordId}`}>
              Review and sign the locked charter
            </a>
          ) : owner ? (
            <button
              type="button"
              className="btn seal"
              disabled={busy || problems.length > 0 || saving !== "saved"}
              onClick={() => void freeze()}
            >
              {busy ? "Locking…" : "Lock the charter for signing"}
            </button>
          ) : null}
          {owner && saving === "error" ? (
            <p className="small" style={{ margin: 0 }}>
              The latest changes aren&apos;t saved, so the charter can&apos;t be locked yet. Edit
              anything to try saving again.
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="error" style={{ margin: 0 }}>
              {error}
            </p>
          ) : null}
        </section>
        <section className="draft-cert" aria-label="The certificate, as it will read">
          <p className="kicker">The certificate, as it will read</p>
          <Certificate
            id={id}
            name={d.name.trim() || "Your venture"}
            tagline={d.tagline.trim() || null}
            formed={0}
            owners={d.founders.map((f) => ({
              name: f.name.trim() || "A founder",
              address: f.address,
              id: f.key,
              shares: f.shares,
              founder: true,
            }))}
            sealSize={84}
          />
        </section>
        <section className="sheet">
          <p className="kicker">The charter, as it reads</p>
          <CharterText charter={d.charter} findings={findings} />
        </section>
      </aside>
    </div>
  );
}
