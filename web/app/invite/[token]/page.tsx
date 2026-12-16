import { blocksToWords, lint } from "@cohold/protocol";
import type { Metadata } from "next";
import Link from "next/link";
import { Certificate } from "@/components/Certificate";
import { CharterText } from "@/components/CharterText";
import { getViewer } from "@/server/auth/viewer";
import { inviteInfo } from "@/server/drafts";
import { Accept } from "./Accept";

export const metadata: Metadata = { title: "Invitation" };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await inviteInfo(token) : undefined;
  if (!info || info.draft.status === "abandoned") {
    return (
      <div className="narrow">
        <h1>This invitation doesn&apos;t work</h1>
        <p>It may have been withdrawn. Ask whoever sent it for a new one.</p>
      </div>
    );
  }
  const viewer = await getViewer();
  const d = info.draft.data;
  const owner = d.founders.find((f) => f.person_id === info.draft.owner_id);
  const next = `/invite/${token}`;
  // The founder row this invitation fills: what the invitee is being offered.
  const me = d.founders.find((f) => f.email?.toLowerCase() === info.email.toLowerCase());
  const total = d.founders.reduce((n, f) => n + f.shares, 0);
  const offer = me
    ? `${me.shares.toLocaleString("en-US")} shares${total ? ` (${((me.shares / total) * 100).toFixed(1).replace(/\.0$/, "")}% of the founders')` : ""}${me.role ? ` as ${me.role}` : ""}, ${
        me.vesting
          ? `vesting over ${blocksToWords(me.vesting.duration_blocks)} with a ${blocksToWords(me.vesting.cliff_blocks)} cliff`
          : "with no vesting"
      }`
    : null;
  return (
    <div className="wrap">
      <div className="grid side">
        <div className="stack">
          <p className="kicker">Invitation</p>
          <h1>Co-found {d.name.trim() || "a new venture"}</h1>
          <p className="lede">
            {owner?.name || "A founder"} invited you to found it with them.
            {offer ? (
              <>
                {" "}
                You&apos;d hold <strong>{offer}</strong>.
              </>
            ) : null}
          </p>
          <Certificate
            id={info.draft_id}
            name={d.name.trim() || "A new venture"}
            tagline={d.tagline || null}
            formed={0}
            owners={d.founders.map((f) => ({
              name: f.name || "A founder",
              address: f.address,
              id: f.key,
              shares: f.shares,
              founder: true,
            }))}
          />
          <h2 className="invite-h">The charter you&apos;d sign</h2>
          <p className="muted" style={{ margin: 0 }}>
            The rules everyone, founders included, would sign up to, as they stand now.
          </p>
          <section className="sheet">
            <CharterText charter={d.charter} findings={lint(d.charter)} />
          </section>
        </div>
        <aside className="card stack" style={{ position: "sticky", top: 84 }}>
          <h2 style={{ margin: 0 }}>Join</h2>
          {info.accepted_at && info.person_id !== viewer?.personId ? (
            <p className="small" style={{ margin: 0 }}>
              This invitation was already accepted.
            </p>
          ) : !viewer ? (
            <>
              <p className="small" style={{ margin: 0 }}>
                Sign in (or join) with <span className="nowrap">{info.email}</span> to accept.
              </p>
              <Link className="btn primary" href={`/signin?next=${encodeURIComponent(next)}`}>
                Sign in to accept
              </Link>
            </>
          ) : viewer.addresses.length === 0 ? (
            <>
              <p className="small" style={{ margin: 0 }}>
                First, make the key you&apos;ll sign with.
              </p>
              <Link className="btn primary" href={`/key?next=${encodeURIComponent(next)}`}>
                Make your signing key
              </Link>
            </>
          ) : (
            <Accept token={token} addresses={viewer.addresses} />
          )}
        </aside>
      </div>
    </div>
  );
}
