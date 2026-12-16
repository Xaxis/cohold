/**
 * A venture's register at a glance: its seal, its name, who holds what (drawn as one bar split by
 * holding, then listed) and who signed it. Everything on it comes from the register, so it is a
 * picture of the record, not a claim beside it.
 */
import type { CSSProperties } from "react";
import { fmt, short } from "./format";
import { Seal } from "./Seal";

export interface CertOwner {
  name: string;
  /** Null for a founder who hasn't made a key yet: a draft's, before they accept. */
  address: string | null;
  shares: number;
  founder: boolean;
  /** Tells owners apart when they have no address yet. */
  id?: string;
}

const share = (n: number, total: number) => {
  const p = (n / total) * 100;
  return `${p.toFixed(p === 100 || p === 0 ? 0 : 1).replace(/\.0$/, "")}%`;
};

export function Certificate({
  id,
  name,
  nameAs = "p",
  tagline,
  formed,
  owners,
  turning = false,
  sealSize = 96,
  stamp,
  className,
}: {
  /** The formation record's id: the seal and the register's number. */
  id: string;
  name: string;
  /** The page's own title when the certificate heads it. */
  nameAs?: "h1" | "p";
  tagline?: string | null;
  /** The block it was formed at; 0 for a draft, which says so. */
  formed: number;
  owners: CertOwner[];
  turning?: boolean;
  sealSize?: number;
  /** A status pressed beside the name, e.g. "Confirmed by Bitcoin". */
  stamp?: React.ReactNode;
  className?: string;
}) {
  const total = owners.reduce((n, o) => n + o.shares, 0);
  const signers = owners.filter((o) => o.founder);
  const Name = nameAs;
  return (
    <div className={`cert${className ? ` ${className}` : ""}`}>
      <div className="cert-top">
        <span>Register No. {id.slice(0, 8)}</span>
        {formed > 0 ? (
          <span className="block">formed at block {fmt(formed)}</span>
        ) : (
          <span>Not formed yet: a draft</span>
        )}
      </div>
      <div className="cert-mast">
        <Seal
          hex={id}
          size={sealSize}
          label={name.toUpperCase()}
          turning={turning}
          title={`${name}'s seal, cut from record ${id.slice(0, 8)}`}
        />
        <div className="cert-title">
          <Name className="cert-name">{name}</Name>
          {tagline ? <p className="cert-tag">{tagline}</p> : null}
        </div>
        {stamp ? <div className="cert-stamp">{stamp}</div> : null}
      </div>
      {total > 0 ? (
        <div className="cert-split" aria-hidden="true">
          {owners.map((o, i) => (
            <i
              key={o.id ?? o.address ?? i}
              className={`o${String(i % 6)}`}
              style={{ "--w": String(o.shares / total) } as CSSProperties}
            />
          ))}
        </div>
      ) : null}
      <ul className="cert-owners">
        {owners.slice(0, 5).map((o, i) => (
          <li key={o.id ?? o.address ?? i} className={`o${String(i % 6)}`}>
            <span className="who">{o.name}</span>
            <span className="key">{o.address ? short(o.address, 6) : "no key yet"}</span>
            <span className="num">{fmt(o.shares)}</span>
            <span className="pc num">{total ? share(o.shares, total) : ""}</span>
          </li>
        ))}
        {owners.length > 5 ? <li className="more">and {fmt(owners.length - 5)} more</li> : null}
      </ul>
      {signers.length ? (
        <div className="cert-foot">
          <span className="cert-by">{formed > 0 ? "Signed by" : "To be signed by"}</span>
          {signers.slice(0, 4).map((s) => (
            <span key={s.id ?? s.address} className={`sig${formed > 0 ? " done" : ""}`}>
              {s.name}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
