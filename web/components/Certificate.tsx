/**
 * A venture as the paper it would have been a century ago: a share certificate. An engraved
 * border, the venture's own rosette printed faintly beneath, its owners and their holdings, the
 * founders' signature lines and the block it was formed at. Everything on it comes from the
 * register, so it is a picture of the record, not a claim beside it.
 */
import { fmt, short } from "./format";
import { Seal } from "./Seal";
import { Tilt } from "./Tilt";

export interface CertOwner {
  name: string;
  address: string;
  shares: number;
  founder: boolean;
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
  sealSize = 136,
  stamp,
  className,
}: {
  /** The formation record's id: the seal and the certificate's number. */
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
  /** A rubber stamp pressed on the corner, e.g. "Confirmed by Bitcoin". */
  stamp?: React.ReactNode;
  className?: string;
}) {
  const total = owners.reduce((n, o) => n + o.shares, 0);
  const signers = owners.filter((o) => o.founder);
  const Name = nameAs;
  return (
    <Tilt className={`cert${className ? ` ${className}` : ""}`}>
      <div className="cert-paper">
        <div className="cert-under" aria-hidden="true">
          <Seal hex={id} size={560} label={name.toUpperCase()} mono />
        </div>
        <span className="cert-edge t" aria-hidden="true" />
        <span className="cert-edge b" aria-hidden="true" />
        <span className="cert-edge l" aria-hidden="true" />
        <span className="cert-edge r" aria-hidden="true" />
        {stamp ? <div className="cert-stamp">{stamp}</div> : null}
        <div className="cert-top">
          <span>Certificate of ownership</span>
          <span className="mono">No. {id.slice(0, 8)}</span>
        </div>
        <div className="cert-mast">
          <div className="cert-seal">
            <Seal
              hex={id}
              size={sealSize}
              label={name.toUpperCase()}
              turning={turning}
              title={`${name}'s seal, cut from record ${id.slice(0, 8)}`}
            />
          </div>
          <div>
            <p className="cert-pre">The register of</p>
            <Name className="cert-name">{name}</Name>
            {tagline ? <p className="cert-tag">{tagline}</p> : null}
          </div>
        </div>
        <p className="cert-pre">records these owners, under one signed charter:</p>
        <ul className="cert-owners">
          {owners.slice(0, 5).map((o, i) => (
            <li key={o.address} className={`o${String(i % 6)}`}>
              <span className="who">{o.name}</span>
              <span className="lead" aria-hidden="true" />
              <span className="num">{fmt(o.shares)}</span>
              <span className="pc num">{total ? share(o.shares, total) : ""}</span>
            </li>
          ))}
          {owners.length > 5 ? <li className="more">and {fmt(owners.length - 5)} more</li> : null}
        </ul>
        <div className="cert-foot">
          {signers.slice(0, 3).map((s) => (
            <div key={s.address} className="sig">
              <span className="sig-name">{s.name}</span>
              <span className="sig-key">{short(s.address, 6)}</span>
            </div>
          ))}
          <div className="cert-block">
            {formed > 0 ? (
              <>
                <span>Formed at block</span>
                <b className="num">{fmt(formed)}</b>
              </>
            ) : (
              <span>Not formed yet: a draft</span>
            )}
          </div>
        </div>
      </div>
    </Tilt>
  );
}
