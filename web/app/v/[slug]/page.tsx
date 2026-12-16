import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fmt } from "@/components/format";
import { Seal } from "@/components/Seal";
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
  const total = s.holders.reduce((n, h) => n + h.outstanding, 0);
  const names = new Map(s.holders.map((h) => [h.address, h.names[0]]));
  return (
    <>
      <div className="wrap">
        {formedNow ? (
          <p className="note ok">
            Every founder has signed. {v.name} exists, and its charter binds everyone in it. Each
            signature anchors to Bitcoin within a few hours.
          </p>
        ) : null}
        <header className="v-head">
          <div className="v-top">
            <span>Register No. {v.id.slice(0, 8)}</span>
            <p className="live">
              <i aria-hidden="true" /> Live at block {fmt(view.tip)}
            </p>
          </div>
          <div className="v-mast">
            <div className="v-title">
              <h1>{v.name}</h1>
              {v.tagline ? <p className="lede">{v.tagline}</p> : null}
              {s.formed > 0 ? (
                <p className="v-formed">
                  Formed at <span className="block">block {fmt(s.formed)}</span>, signed by{" "}
                  {s.seats
                    .filter((x) => x.status === "seated")
                    .map((x) => names.get(x.address) ?? x.address.slice(0, 10))
                    .join(", ")}
                </p>
              ) : null}
            </div>
            <Seal
              hex={v.id}
              size={220}
              label={v.name.toUpperCase()}
              turning
              title={`${v.name}'s seal, cut from its formation record ${v.id.slice(0, 8)}`}
            />
          </div>
          {total > 0 ? (
            <div className="v-split" aria-hidden="true">
              {s.holders.map((h, i) => (
                <i
                  key={h.address}
                  className={`o${String(i % 6)}`}
                  style={{ "--w": String(h.outstanding / total) } as React.CSSProperties}
                />
              ))}
            </div>
          ) : null}
          <dl className="facts v-facts">
            <div>
              <dt>Shares</dt>
              <dd className="num">{fmt(s.totals.outstanding)}</dd>
            </div>
            <div>
              <dt>Owners</dt>
              <dd className="num">{fmt(s.holders.length)}</dd>
            </div>
            <div>
              <dt>Founders seated</dt>
              <dd className="num">{fmt(seated)}</dd>
            </div>
            <div>
              <dt>Votes open</dt>
              <dd className="num">{fmt(s.proposals.filter((p) => p.status === "open").length)}</dd>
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
            <a href="#founders">Founders</a>
            <a href="#charter">Charter</a>
            <a href="#register">Register</a>
            <a href="#check">Check it</a>
            <a href="#back">Back it</a>
          </nav>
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
