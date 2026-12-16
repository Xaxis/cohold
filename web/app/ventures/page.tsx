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
        <h1>Ventures on the record</h1>
        <p className="lede">
          Every venture here runs under a charter all its founders signed. Each seal is cut from the
          venture&apos;s own formation record. Open one to see who owns it, how it&apos;s governed,
          and to check it yourself.
        </p>
      </header>
      <ol className="plain v-list">
        <li className="v-row v-row-head" aria-hidden="true">
          <span>No.</span>
          <span />
          <span>Venture</span>
          <span>Formed</span>
        </li>
        {list.map((v, i) => (
          <Reveal as="li" key={v.id} delay={Math.min(i, 6) * 40}>
            <Link href={`/v/${v.slug}`} className="v-row">
              <span className="v-no">{v.id.slice(0, 8)}</span>
              <Seal hex={v.id} size={56} label={v.name.toUpperCase()} />
              <span className="v-what">
                <strong>{v.name}</strong>
                {v.tagline ? <span>{v.tagline}</span> : null}
              </span>
              <span className="v-when">
                {v.formed_at.toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  timeZone: "UTC",
                })}
                <span aria-hidden="true"> →</span>
              </span>
            </Link>
          </Reveal>
        ))}
        {/* The next line of the register, left blank for whoever forms next. */}
        <li>
          <Link href={start} className="v-row v-next">
            <span className="v-no">________</span>
            <Seal hex="the-next-venture" size={56} label="YOURS NEXT" className="dim" />
            <span className="v-what">
              <strong>{list.length ? "Your venture" : "Yours could be the first"}</strong>
              <span>
                Draft a charter, invite your co-founders, sign. Free while you&apos;re small.
              </span>
            </span>
            <span className="v-when">
              Start one<span aria-hidden="true"> →</span>
            </span>
          </Link>
        </li>
      </ol>
    </div>
  );
}
