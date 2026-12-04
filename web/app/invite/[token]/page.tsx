import { lint } from "@cohold/protocol";
import type { Metadata } from "next";
import Link from "next/link";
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
  return (
    <div className="wrap">
      <div className="grid side">
        <div className="stack">
          <p className="kicker">Invitation</p>
          <h1>Co-found {d.name.trim() || "a new venture"}</h1>
          <p className="lede">
            {owner?.name || "A founder"} invited you to found it with them. Below is the charter as
            it stands: the rules everyone, founders included, would sign up to.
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
                Sign in (or join) with {info.email} to accept.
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
