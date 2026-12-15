import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/Reveal";
import { Seal } from "@/components/Seal";
import { getViewer } from "@/server/auth/viewer";
import { listedVentures } from "@/server/ventures";

export const metadata: Metadata = { title: "Ventures" };

export default async function Ventures() {
  const [list, viewer] = await Promise.all([listedVentures(), getViewer().catch(() => undefined)]);
  const start = viewer ? "/home" : "/signin?next=/home";
  return (
    <div className="wrap">
      <header className="section-head page-head">
        <p className="kicker">The register</p>
        <h1>
          Ventures, <em>on the record</em>
        </h1>
        <p className="lede">
          Every venture here runs under a signed charter. Each seal is cut from the venture&apos;s
          own formation record. Open one to see who owns it, how it&apos;s governed, and to check it
          yourself.
        </p>
      </header>
      {list.length ? (
        <ul className="plain v-grid">
          {list.map((v, i) => (
            <Reveal as="li" key={v.id} delay={(i % 3) * 70}>
              <Link href={`/v/${v.slug}`} className="v-card">
                <span className="cert-edge t" aria-hidden="true" />
                <span className="cert-edge b" aria-hidden="true" />
                <span className="v-card-top">
                  <span>Certificate of ownership</span>
                  <span className="mono">No. {v.id.slice(0, 8)}</span>
                </span>
                <Seal hex={v.id} size={120} label={v.name.toUpperCase()} />
                <strong>{v.name}</strong>
                {v.tagline ? <span className="v-card-tag">{v.tagline}</span> : null}
                <span className="v-card-go">
                  Open the register <span aria-hidden="true">→</span>
                </span>
              </Link>
            </Reveal>
          ))}
          {/* The next line of the register, left blank for whoever forms next. */}
          <Reveal as="li" delay={(list.length % 3) * 70}>
            <Link href={start} className="v-card v-next">
              <span className="v-card-top">
                <span>Certificate of ownership</span>
                <span className="mono">No. ________</span>
              </span>
              <Seal hex="the-next-venture" size={120} label="YOURS NEXT" className="dim" />
              <strong>Your venture</strong>
              <span className="v-card-tag">
                Draft a charter, invite your co-founders, sign. Free while you&apos;re small.
              </span>
              <span className="v-card-go">
                Start a venture <span aria-hidden="true">→</span>
              </span>
            </Link>
          </Reveal>
        </ul>
      ) : (
        <div className="v-ghost">
          <Seal hex="the-first-venture" size={140} label="YOURS" className="dim" />
          <p className="muted">No ventures yet. Yours could be the first.</p>
        </div>
      )}
    </div>
  );
}
