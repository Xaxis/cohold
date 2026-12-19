import type { Metadata } from "next";
import Link from "next/link";
import {
  OPEN_OWNERS,
  PILOT_ENDS,
  REGISTER_MONTH,
  REGISTER_YEAR,
  STUDIO_EXTRA,
  STUDIO_VENTURES,
  STUDIO_YEAR,
  usd,
} from "@/lib/pricing";
import { getViewer } from "@/server/auth/viewer";
import { PriceMeter } from "./PriceMeter";

export const metadata: Metadata = {
  title: "Pricing",
  description: `Free during the pilot, until ${PILOT_ENDS}. After it: free up to ${String(OPEN_OWNERS)} owners, then one flat price per venture. Never per owner, never a cut of a raise, and checking a venture is always free.`,
};

/** The three plans, as the columns of one table. */
const PLANS = [
  {
    key: "open",
    name: "Open",
    price: "$0",
    per: "for good",
    short: "for good",
    who: `Ventures with up to ${String(OPEN_OWNERS)} owners`,
  },
  {
    key: "register",
    name: "Register",
    price: usd(REGISTER_YEAR),
    per: `a year per venture, or ${usd(REGISTER_MONTH)} a month`,
    short: "a year",
    who: "Ventures of any size",
  },
  {
    key: "studio",
    name: "Studio",
    price: usd(STUDIO_YEAR),
    per: "a year",
    short: "a year",
    who: "Accelerators, funds and law firms",
  },
] as const;

/** What each plan holds, row by row: true, false, or what it holds. `soon` ships during 2027. */
const ROWS: {
  text: string;
  soon?: boolean;
  has: [boolean | string, boolean | string, boolean | string];
}[] = [
  { text: "A charter in plain words, enforced by code", has: [true, true, true] },
  { text: "Founder shares, vesting and seats for terms", has: [true, true, true] },
  { text: "Share-weighted votes that count themselves", has: [true, true, true] },
  { text: "Signing with passkeys; anchoring on Bitcoin", has: [true, true, true] },
  { text: "Your AI assistant through MCP", has: [true, true, true] },
  { text: "A public register, badge and open verifier", has: [true, true, true] },
  { text: "Owners", has: [`up to ${String(OPEN_OWNERS)}`, "unlimited", "unlimited"] },
  {
    text: "Ventures",
    has: ["one", "one", `${String(STUDIO_VENTURES)}, then ${usd(STUDIO_EXTRA)} each`],
  },
  { text: "Bring your cap table: CSV and OCF import", soon: true, has: [false, true, true] },
  {
    text: "The legal ledger kit: §224 adoption, §158 resolution, §151(f) notices, §219 lists",
    soon: true,
    has: [false, true, true],
  },
  {
    text: "Holders' addresses kept private, shown to owners on request",
    soon: true,
    has: [false, true, true],
  },
  { text: "Help from a person", has: [false, true, true] },
  { text: "Charter templates for a whole cohort", soon: true, has: [false, false, true] },
  { text: "One view of every register you run", soon: true, has: [false, false, true] },
];

const ASKED: { q: string; a: React.ReactNode }[] = [
  {
    q: "Why one flat price?",
    a: "Because your register shouldn't get dearer as more people own a piece of you. Pricing per owner taxes the thing Cohold is for. And a fee tied to money raised would make Cohold look like a broker, which it is not.",
  },
  {
    q: "What happens to my venture if Cohold shuts down?",
    a: (
      <>
        Nothing that matters. Every record is signed by its owners and anchored to Bitcoin. Download
        your venture's bundle from its page and the open verifier rebuilds the whole register from
        it, with no Cohold in the loop. <Link href="/how">How it works</Link> shows each step.
      </>
    ),
  },
  {
    q: "Does Cohold ever hold money or keys?",
    a: "No. Your signing key is made from your passkey in your browser and never leaves it. Cohold lists no offerings, matches no investors and touches no funds.",
  },
  {
    q: "What does the pilot mean for me?",
    a: `Everything on this page is free for everyone until ${PILOT_ENDS}, whatever the size of your venture. Before the pilot ends, every venture's owners hear what changes, with at least 60 days' notice. A venture that doesn't pay keeps its register: it stays public and checkable either way.`,
  },
  {
    q: "Is the legal ledger kit legal advice?",
    a: "No. It drafts the documents Delaware law asks for when a company keeps its stock ledger on a distributed network, so your counsel starts from a complete set instead of a blank page.",
  },
];

export default async function PricingPage() {
  const viewer = await getViewer().catch(() => undefined);
  const start = viewer ? "/home" : "/signin?next=/home";
  return (
    <div className="wrap pr">
      <header className="pr-head">
        <p className="kicker">Pricing</p>
        <h1>One price per venture. It doesn&apos;t grow when you do.</h1>
        <p className="lede">
          Free during the pilot, until {PILOT_ENDS}. After it, a venture with up to {OPEN_OWNERS}{" "}
          owners stays free, and any bigger venture pays one flat price. Checking a venture is free
          for everyone, always.
        </p>
      </header>

      <PriceMeter />

      <section className="pr-plans" aria-labelledby="pr-plans-h">
        <h2 id="pr-plans-h" className="sr-only">
          Plans
        </h2>
        <p className="pr-every">
          <span className="label">Every plan</span>
          {ROWS.filter((r) => r.has.every((h) => h === true))
            .map((r) => r.text)
            .join(" · ")}
        </p>
        <table className="pr-table">
          <thead>
            <tr>
              <td />
              {PLANS.map((p) => (
                <th key={p.key} scope="col" className={p.key === "register" ? "main" : undefined}>
                  <span className="pr-name">{p.name}</span>
                  <span className="pr-big">{p.price}</span>
                  <span className="pr-per">{p.per}</span>
                  <span className="pr-short">{p.short}</span>
                  <span className="pr-who">{p.who}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.filter((r) => !r.has.every((h) => h === true)).map((r) => (
              <tr key={r.text}>
                <th scope="row">
                  {r.text}
                  {r.soon ? <span className="pr-soon">2027</span> : null}
                </th>
                {r.has.map((h, i) => (
                  <td
                    key={PLANS[i]?.key}
                    className={PLANS[i]?.key === "register" ? "main" : undefined}
                  >
                    {h === true ? (
                      <span className="pr-yes" role="img" aria-label="included" />
                    ) : h === false ? (
                      <span className="pr-no" role="img" aria-label="not included" />
                    ) : (
                      h
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="small muted pr-soon-note">
          <span className="pr-soon">2027</span> ships during 2027, and is part of the plan the day
          it does.
        </p>
      </section>

      <section className="pr-never" aria-labelledby="pr-never-h">
        <h2 id="pr-never-h">What Cohold never charges for</h2>
        <ul>
          <li>
            <b>A cut</b>
            <span>of anything you raise, sell or trade</span>
          </li>
          <li>
            <b>Per owner</b>
            <span>however many people own a piece</span>
          </li>
          <li>
            <b>To check</b>
            <span>any venture, for anyone, on the site or off it</span>
          </li>
        </ul>
      </section>

      <section className="pr-asked" aria-labelledby="pr-asked-h">
        <h2 id="pr-asked-h">Asked often</h2>
        <dl>
          {ASKED.map((x) => (
            <div key={x.q}>
              <dt>{x.q}</dt>
              <dd>{x.a}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="pr-close">
        <h2>Start free. Stay as long as you like.</h2>
        <div className="row">
          <Link className="btn primary big" href={start}>
            Start a venture
          </Link>
          <Link className="btn big" href="/v/demo-co">
            See a venture
          </Link>
        </div>
      </section>
    </div>
  );
}
