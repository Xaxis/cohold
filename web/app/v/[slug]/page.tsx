import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fmt } from "@/components/format";
import { ventureView } from "@/server/register/store";
import { findVenture } from "@/server/ventures";
import { VentureLive, type WireRecord } from "./VentureLive";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const v = await findVenture((await params).slug);
  return v
    ? {
        title: v.name,
        description:
          v.tagline || `${v.name} on Cohold: its charter, owners and votes, verifiable by anyone.`,
      }
    : {};
}

export default async function VenturePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const v = await findVenture((await params).slug);
  if (!v) notFound();
  const view = await ventureView(v.id);
  if (!view) notFound();
  const formedNow = (await searchParams).formed;
  const records: WireRecord[] = view.records.map((r) => {
    const sigs = new Map<string, number | null>();
    for (const s of r.stamps) {
      const p = sigs.get(s.address);
      if (p === undefined || (s.anchor !== null && (p === null || s.anchor < p)))
        sigs.set(s.address, s.anchor);
    }
    return { id: r.id, body: r.body, sigs: [...sigs] };
  });
  const s = view.now;
  return (
    <>
      <div className="wrap">
        {formedNow ? (
          <p className="note ok">
            Every founder has signed. {v.name} exists, and its charter binds everyone in it. Each
            signature anchors to Bitcoin within a few hours.
          </p>
        ) : null}
        <p className="kicker">Venture</p>
        <h1 style={{ marginBottom: 6 }}>{v.name}</h1>
        {v.tagline ? <p className="lede">{v.tagline}</p> : null}
        <p className="small muted">
          {s.entity
            ? `${s.entity.legal_name} · ${s.entity.jurisdiction} · `
            : "No legal entity named yet · "}
          formed at block {fmt(s.formed)} · {s.seats.filter((x) => x.status === "seated").length}{" "}
          founder(s) · {s.holders.length} owner(s)
        </p>
      </div>
      <VentureLive slug={v.slug} records={records} tip={view.tip} serverRoot={view.root} />
    </>
  );
}
