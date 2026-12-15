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

/** What each plan holds. `soon` marks what ships during 2027, said plainly on the page. */
const PLANS: {
  key: string;
  name: string;
  price: string;
  per: string;
  who: string;
  has: { text: string; soon?: boolean }[];
}[] = [
  {
    key: "open",
    name: "Open",
    price: "$0",
    per: "for good",
    who: `Ventures with up to ${String(OPEN_OWNERS)} owners`,
    has: [
      { text: "A charter in plain words, enforced by code" },
      { text: "Founder shares, vesting and seats for terms" },
      { text: "Share-weighted votes that count themselves" },
      { text: "Signing with passkeys; anchoring on Bitcoin" },
      { text: "Your AI assistant through MCP" },
      { text: "A public register, badge and open verifier" },
    ],
  },
  {
    key: "register",
    name: "Register",
    price: usd(REGISTER_YEAR),
    per: `a year per venture, or ${usd(REGISTER_MONTH)} a month`,
    who: "Ventures of any size",
    has: [
      { text: "Everything in Open" },
      { text: "Unlimited owners" },
      { text: "Bring your cap table: CSV and OCF import", soon: true },
      {
        text: "The legal ledger kit: §224 adoption, §158 resolution, §151(f) notices, §219 lists",
        soon: true,
      },
      { text: "Holders' addresses kept private, shown to owners on request", soon: true },
      { text: "Help from a person" },
    ],
  },
  {
    key: "studio",
    name: "Studio",
    price: usd(STUDIO_YEAR),
    per: "a year",
    who: "Accelerators, funds and law firms",
    has: [
      {
        text: `Register for up to ${String(STUDIO_VENTURES)} ventures, then ${usd(STUDIO_EXTRA)} each`,
      },
      { text: "Charter templates for a whole cohort", soon: true },
      { text: "One view of every register you run", soon: true },
    ],
  },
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
        <h1>
          One price per venture. <em>It doesn&apos;t grow when you do.</em>
        </h1>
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
        {PLANS.map((p) => (
          <article key={p.key} className={`pr-plan${p.key === "register" ? " main" : ""}`}>
            <div className="cert-edge t" aria-hidden="true" />
            <div className="cert-edge b" aria-hidden="true" />
            <header>
              <h3>{p.name}</h3>
              <p className="small muted">{p.who}</p>
            </header>
            <p className="pr-plan-price">
              <span className="num">{p.price}</span> <span className="small muted">{p.per}</span>
            </p>
            <ul>
              {p.has.map((h) => (
                <li key={h.text}>
                  {h.text}
                  {h.soon ? <span className="pr-soon">2027</span> : null}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>
      <p className="small muted pr-soon-note">
        <span className="pr-soon">2027</span> ships during 2027, and is part of the plan the day it
        does.
      </p>

      <section className="pr-never" aria-labelledby="pr-never-h">
        <h2 id="pr-never-h">What Cohold never charges for</h2>
        <ul>
          <li>
            <span className="stamp danger">Not a cut</span>
            <span>of anything you raise, sell or trade</span>
          </li>
          <li>
            <span className="stamp danger">Not per owner</span>
            <span>however many people own a piece</span>
          </li>
          <li>
            <span className="stamp danger">Not to check</span>
            <span>any venture, for anyone, on the site or off it</span>
          </li>
        </ul>
      </section>

      <section className="pr-asked" aria-labelledby="pr-asked-h">
        <h2 id="pr-asked-h">Asked often</h2>
        {ASKED.map((x) => (
          <details key={x.q}>
            <summary>{x.q}</summary>
            <p>{x.a}</p>
          </details>
        ))}
      </section>

      <section className="pr-close">
        <h2>
          Start free. <em>Stay as long as you like.</em>
        </h2>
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
