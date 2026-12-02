import type { Metadata } from "next";
import Link from "next/link";
import { listedVentures } from "@/server/ventures";

export const metadata: Metadata = { title: "Ventures" };

export default async function Ventures() {
  const list = await listedVentures();
  return (
    <div className="narrow stack">
      <h1>Ventures</h1>
      <p className="lede">
        Every venture here runs under a signed charter. Open one to see who owns it, how it&apos;s
        governed, and to check it yourself.
      </p>
      {list.length ? (
        <ul className="stack" style={{ listStyle: "none", padding: 0 }}>
          {list.map((v) => (
            <li key={v.id} className="card">
              <Link href={`/v/${v.slug}`}>
                <strong style={{ fontFamily: "var(--serif)", fontSize: "1.2rem" }}>{v.name}</strong>
              </Link>
              {v.tagline ? <p style={{ margin: "4px 0 0" }}>{v.tagline}</p> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No ventures yet. Yours could be the first.</p>
      )}
    </div>
  );
}
