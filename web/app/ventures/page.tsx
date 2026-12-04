import type { Metadata } from "next";
import Link from "next/link";
import { Seal } from "@/components/Seal";
import { listedVentures } from "@/server/ventures";

export const metadata: Metadata = { title: "Ventures" };

export default async function Ventures() {
  const list = await listedVentures();
  return (
    <div className="wrap">
      <header className="section-head">
        <p className="kicker">The register</p>
        <h1>Ventures</h1>
        <p className="lede">
          Every venture here runs under a signed charter. Open one to see who owns it, how it&apos;s
          governed, and to check it yourself.
        </p>
      </header>
      {list.length ? (
        <ul className="plain v-grid">
          {list.map((v) => (
            <li key={v.id}>
              <Link href={`/v/${v.slug}`} className="v-card">
                <Seal hex={v.id} size={96} label={v.name.toUpperCase()} />
                <span>
                  <strong>{v.name}</strong>
                  {v.tagline ? <span className="muted">{v.tagline}</span> : null}
                  <span className="hash">{v.id.slice(0, 16)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No ventures yet. Yours could be the first.</p>
      )}
    </div>
  );
}
