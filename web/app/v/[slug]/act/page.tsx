import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/auth/viewer";
import { ventureView } from "@/server/register/store";
import { findVenture } from "@/server/ventures";
import { Act } from "./Act";

export const metadata: Metadata = { title: "Post or act" };

export default async function ActPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await requireViewer(`/v/${slug}/act`);
  const v = await findVenture(slug);
  if (!v) notFound();
  const view = await ventureView(v.id);
  if (!view) notFound();
  const s = view.now;
  const seats = s.seats.filter(
    (x) => x.status === "seated" && viewer.addresses.includes(x.address),
  );
  const holdings = s.holders
    .filter((h) => viewer.addresses.includes(h.address))
    .map((h) => ({ address: h.address, outstanding: h.outstanding }));
  return (
    <div className="narrow stack">
      <p className="kicker">
        <Link href={`/v/${v.slug}`}>{v.name}</Link> · Post or act
      </p>
      <h1>Post or act</h1>
      {seats.length || holdings.length ? (
        <Act
          venture={s.venture}
          head={s.head}
          tip={view.tip}
          slug={v.slug}
          seats={seats.map((x) => ({ address: x.address, name: x.name }))}
          holdings={holdings}
          keys={viewer.addresses}
          onLeave={s.charter.founders.on_leave}
        />
      ) : (
        <p className="note">
          Only owners and seated founders of {v.name} can act here, signing with their key. To open
          a vote instead, see <Link href={`/v/${v.slug}/propose`}>Propose a vote</Link>.
        </p>
      )}
    </div>
  );
}
