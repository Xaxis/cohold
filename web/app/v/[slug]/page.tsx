import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Certificate } from "@/components/Certificate";
import { fmt } from "@/components/format";
import { getViewer } from "@/server/auth/viewer";
import { type Supporter, supportersOf, unconfirmedGifts } from "@/server/backing";
import { ventureView } from "@/server/register/store";
import { findVenture } from "@/server/ventures";
import { Backing, type WireSupporter } from "./Backing";
import { VentureLive, type WireRecord } from "./VentureLive";

const wire = (x: Supporter): WireSupporter => ({
  id: x.id,
  name: x.name,
  source: x.source,
  kinds: x.kinds,
  amount_sats: x.amount_sats === null ? null : Number(x.amount_sats),
  note: x.note,
  status: x.status,
  preimage: x.preimage,
  payment_hash: x.payment_hash,
  when: (x.paid_at ?? x.created_at).toISOString(),
});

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
  const viewer = await getViewer();
  const founder =
    !!viewer && s.seats.some((x) => x.status === "seated" && viewer.addresses.includes(x.address));
  const [supporters, unconfirmed] = await Promise.all([
    supportersOf(v.id),
    founder ? unconfirmedGifts(v.id) : Promise.resolve([]),
  ]);
  const seated = s.seats.filter((x) => x.status === "seated").length;
  return (
    <>
      <div className="wrap">
        {formedNow ? (
          <p className="note ok">
            Every founder has signed. {v.name} exists, and its charter binds everyone in it. Each
            signature anchors to Bitcoin within a few hours.
          </p>
        ) : null}
        <header className="v-hero">
          <Certificate
            id={v.id}
            name={v.name}
            nameAs="h1"
            formed={s.formed}
            owners={s.holders.map((h) => ({
              name: h.names[0] ?? h.address.slice(0, 10),
              address: h.address,
              shares: h.outstanding,
              founder: s.seats.some((x) => x.address === h.address && x.status === "seated"),
            }))}
            sealSize={150}
          />
          <div className="v-panel">
            <p className="live">
              <i aria-hidden="true" /> Live at block {fmt(view.tip)}
            </p>
            {v.tagline ? <p className="lede">{v.tagline}</p> : null}
            <dl className="facts">
              <div>
                <dt>Shares</dt>
                <dd>{fmt(s.totals.outstanding)}</dd>
              </div>
              <div>
                <dt>Owners</dt>
                <dd>{fmt(s.holders.length)}</dd>
              </div>
              <div>
                <dt>Founders seated</dt>
                <dd>{fmt(seated)}</dd>
              </div>
              <div>
                <dt>Votes open</dt>
                <dd>{fmt(s.proposals.filter((p) => p.status === "open").length)}</dd>
              </div>
              <div>
                <dt>Charter</dt>
                <dd>
                  version {s.charter.version}
                  {s.charters.length > 1 ? `, amended ${String(s.charters.length - 1)}×` : ""}
                </dd>
              </div>
              <div>
                <dt>Entity</dt>
                <dd>
                  {s.entity ? `${s.entity.legal_name}, ${s.entity.jurisdiction}` : "None named yet"}
                </dd>
              </div>
            </dl>
            <nav className="v-jump" aria-label="On this page">
              <a href="#owners">Owners</a>
              <a href="#votes">Votes</a>
              <a href="#charter">Charter</a>
              <a href="#register">Register</a>
              <a href="#check">Check it</a>
              <a href="#back">Back it</a>
            </nav>
          </div>
        </header>
      </div>
      <VentureLive
        origin={process.env.PUBLIC_ORIGIN ?? "https://cohold.space"}
        slug={v.slug}
        name={v.name}
        records={records}
        tip={view.tip}
        serverRoot={view.root}
      >
        <Backing
          slug={v.slug}
          name={v.name}
          lightning={v.lightning_address}
          supporters={supporters.map(wire)}
          cosign={
            v.cosign_slug
              ? {
                  slug: v.cosign_slug,
                  title: v.cosign_title ?? v.cosign_slug,
                  goal: v.cosign_goal_sats === null ? null : Number(v.cosign_goal_sats),
                  settled: v.cosign_settled_sats === null ? null : Number(v.cosign_settled_sats),
                }
              : null
          }
          founder={founder}
          unconfirmed={unconfirmed.map(wire)}
        />
      </VentureLive>
    </>
  );
}
