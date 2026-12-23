"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { call, messageOf, post } from "@/lib/api";

const n = (k: number, one: string, many: string) => `${String(k)} ${k === 1 ? one : many}`;

/**
 * Deleting the account, at the foot of the key page. It says first what goes and what can't: the
 * records the person signed stay on their registers, and their keys stay theirs. It takes a sign-in
 * from the last ten minutes and the word "delete"; the server checks both.
 */
export function DeleteAccount({
  ventures,
  drafts,
  pending,
  fresh,
}: {
  ventures: { name: string; slug: string }[];
  /** Drafts this person started that haven't formed. */
  drafts: number;
  /** Records this person started that still collect signatures. */
  pending: number;
  fresh: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useId();

  async function remove(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await call("DELETE", "/api/me", { confirm: typed.trim().toLowerCase() });
    if (!r.ok) {
      setBusy(false);
      return setError(messageOf(r, "Couldn't delete your account."));
    }
    // Signed out now: the sign-in page says what happened and how to come back.
    window.location.assign("/signin?deleted=1");
  }

  async function again() {
    setBusy(true);
    await post("/api/auth/signout");
    window.location.assign("/signin?next=/key");
  }

  return (
    <section className="card stack" id="delete" aria-labelledby="delete-h">
      <div>
        <p className="kicker" style={{ margin: 0 }}>
          Account
        </p>
        <h2 id="delete-h" style={{ margin: 0 }}>
          Delete your account
        </h2>
      </div>
      <p style={{ marginBottom: 0 }}>
        Cohold forgets you: your email and name, which keys are yours, your sessions, drafts,
        connected apps and sign-in history, and the orangecheck identity it made for you, unless you
        claimed it.
      </p>
      {drafts || pending ? (
        <ul className="del-yours">
          {drafts ? (
            <li>
              {n(drafts, "draft", "drafts")} you started {drafts === 1 ? "is" : "are"} deleted, for
              you and for anyone you invited.
            </li>
          ) : null}
          {pending ? (
            <li>
              {n(pending, "record", "records")} you started that still{" "}
              {pending === 1 ? "needs" : "need"} signatures {pending === 1 ? "is" : "are"}{" "}
              withdrawn.
            </li>
          ) : null}
        </ul>
      ) : null}
      <ul className="plain del-stays">
        <li>
          <b>Records you signed stay</b> on their registers. They are public and permanent, and
          can&apos;t be taken back by anyone.
        </li>
        <li>
          <b>Your keys stay yours.</b>{" "}
          {ventures.length ? (
            <>
              You sign for{" "}
              {ventures.map((v, i) => (
                <span key={v.slug}>
                  {i > 0 ? (i === ventures.length - 1 ? " and " : ", ") : null}
                  <Link href={`/v/${v.slug}`}>{v.name}</Link>
                </span>
              ))}
              : join again with the same passkey or wallet and you can sign for{" "}
              {ventures.length === 1 ? "it" : "them"} again.
            </>
          ) : (
            "Join again with the same passkey or wallet and they work as before."
          )}
        </li>
      </ul>

      {!fresh ? (
        <p className="note small" style={{ marginBottom: 0 }}>
          For your safety, deleting needs a sign-in from the last ten minutes.{" "}
          <button type="button" className="btn small" disabled={busy} onClick={() => void again()}>
            Sign in again
          </button>
        </p>
      ) : open ? (
        <form className="stack del-confirm" onSubmit={(e) => void remove(e)}>
          <label htmlFor={field}>
            This can&apos;t be undone. Type <b>delete</b> to confirm.
          </label>
          <input
            id={field}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            // biome-ignore lint/a11y/noAutofocus: it opens from the button the person just pressed.
            autoFocus
          />
          <div className="row">
            <button
              type="submit"
              className="btn danger"
              disabled={busy || typed.trim().toLowerCase() !== "delete"}
            >
              {busy ? "Deleting…" : "Delete my account"}
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setTyped("");
                setError(null);
              }}
            >
              Keep it
            </button>
          </div>
        </form>
      ) : (
        <div>
          <button type="button" className="btn danger" onClick={() => setOpen(true)}>
            Delete my account…
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="error" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
