import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/auth/viewer";
import { ventureView } from "@/server/register/store";
import { findVenture } from "@/server/ventures";
import { Propose } from "./Propose";

export const metadata: Metadata = { title: "Propose a vote" };

export default async function ProposePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewer = await requireViewer(`/v/${slug}/propose`);
  const v = await findVenture(slug);
  if (!v) notFound();
  const view = await ventureView(v.id);
  if (!view) notFound();
  const s = view.now;
  const canPropose = viewer.addresses.some(
    (a) =>
      (s.holders.find((h) => h.address === a)?.votes ?? 0) > 0 ||
      s.seats.some((x) => x.address === a && x.status === "seated"),
  );
  return (
    <div className="wrap stack">
      <p className="kicker">
        <Link href={`/v/${v.slug}`}>{v.name}</Link> · Propose a vote
      </p>
      <h1>Propose a vote</h1>
      {canPropose ? (
        <Propose s={s} tip={view.tip} slug={v.slug} />
      ) : (
        <p className="note">
          Only owners and seated founders of {v.name} can open a vote, signing with their key.
        </p>
      )}
    </div>
  );
}
