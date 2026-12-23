import type { Metadata } from "next";
import Link from "next/link";
import { Spy } from "@/components/Spy";
import { CONTACT_EMAIL } from "@/lib/contact";
import { PILOT_ENDS } from "@/lib/pricing";

export const metadata: Metadata = {
  title: "Terms",
  description:
    "The terms for using Cohold, set out like a charter: what Cohold is and isn't, your keys, what signing makes public, the pilot and prices, and what happens if Cohold goes away.",
};

/** The terms, numbered across sections as a charter's clauses are. Last changed: UPDATED. */
const UPDATED = "December 23, 2026";

const SECTIONS: { id: string; title: string; clauses: React.ReactNode[] }[] = [
  {
    id: "what",
    title: "What Cohold is",
    clauses: [
      "Cohold is the service at cohold.space, made and run by Atypic (“we”), a software business based in Alaska, United States. It lets the people behind a venture write a charter, sign it with Bitcoin keys, and keep their shares, seats and votes as signed records that anyone can check.",
      "Cohold is software. It is not a law firm, a broker-dealer, a funding portal, an exchange, an investment adviser or a transfer agent. It lists no offerings, matches no investors, and holds and moves no money.",
      "Nothing Cohold shows you is legal, tax or investment advice. Templates and checks help you write a charter; whether it suits your venture and your law is for you and your counsel.",
    ],
  },
  {
    id: "keys",
    title: "Your keys",
    clauses: [
      "Your signing key is made on your device from your passkey, or comes from your own wallet. We never see it, so we can never sign for you, and we can't recover it for you.",
      "Keep your passkey safe. If you lose access to a key, your venture's charter decides how a new one takes its place.",
      "Anything signed with your key counts as signed by you. Read what a record says before you sign it: Cohold shows you its exact bytes first.",
    ],
  },
  {
    id: "public",
    title: "What signing makes public",
    clauses: [
      "Records you sign are published on the venture's register and timestamped on Bitcoin. They are public, and they are permanent: a signed record can't be deleted, only answered by later records.",
      "Don't put anyone's private details (an address, a tax id, a health fact) into a record. Names and public keys go on the register; the company keeps the rest.",
      <>
        What we keep about you, and who else hears anything, is set out on the{" "}
        <Link href="/privacy">privacy</Link> page.
      </>,
    ],
  },
  {
    id: "use",
    title: "Using Cohold fairly",
    clauses: [
      "Use your own name, and one account for yourself. Don't impersonate anyone, or sign for a venture you have no part in.",
      "Don't use Cohold to offer or sell securities unlawfully, to defraud anyone, or to break any law that applies to you or your venture.",
      "Don't attack the service, get around its limits, or overload it. Reading public registers at a fair pace, by hand or by program, is welcome.",
      "We may suspend an account that breaks these terms. A suspension stops someone signing in; it never changes a register, which only signatures can change.",
      "You can delete your account at any time, on your key page. That deletes what we keep about you. Like a suspension, it never changes a register: records you signed stay on it.",
    ],
  },
  {
    id: "apps",
    title: "Apps you connect",
    clauses: [
      "You can connect an AI assistant or another app to your account. It gets only the access you approve, and you can disconnect it at any time from your key page.",
      "A connected app can read and prepare records for you, but it can never sign. What binds is what you sign, so check what it prepared before you do.",
    ],
  },
  {
    id: "price",
    title: "The pilot and prices",
    clauses: [
      `Cohold is free for everyone during the pilot, until ${PILOT_ENDS}.`,
      <>
        After the pilot, prices are those on the <Link href="/pricing">pricing</Link> page. We give
        every venture's owners at least 60 days' notice before a venture first pays, or before a
        price goes up.
      </>,
      "Cohold never charges a share of money raised, sold or traded, or a price per owner, and checking a venture is always free.",
      "A venture that stops paying keeps its register: it stays public and checkable, and its owners can always download it.",
    ],
  },
  {
    id: "away",
    title: "If Cohold goes away",
    clauses: [
      "We work to keep Cohold running and your records safe, but we can't promise it will never be down or never end.",
      "If we ever decide to shut Cohold down, we will tell every account by email or on the site at least 90 days ahead, and keep every venture's records downloadable until the end.",
      <>
        A venture never depends on us to be checked: its bundle and the open verifier rebuild the
        whole register without Cohold. <Link href="/how">How it works</Link> shows each step.
      </>,
    ],
  },
  {
    id: "law",
    title: "The fine print",
    clauses: [
      "Cohold's code is open source under the MIT license, which governs the code. These terms govern the service at cohold.space.",
      "Cohold is provided as it is. To the extent the law allows, we are not liable for indirect or consequential losses, and our total liability to you is limited to what you paid us in the 12 months before the claim, or $100 if that is more.",
      <>
        These terms are governed by the laws of the State of Alaska, United States, without regard
        to its conflict-of-law rules. Any dispute about them or Cohold will be decided in the state
        or federal courts located in Alaska, and you and Atypic agree to those courts&apos;
        jurisdiction. If you are a consumer, you may also have the right to bring a claim where you
        live. Before going to court, please write to us at{" "}
        <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>: most problems are solved faster
        that way.
      </>,
      "If we change these terms, we say so on this page and, for a change that matters, by email or on the site at least 30 days before it takes effect.",
      <>
        Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> for anything private: a
        privacy request, help deleting your account, or a legal notice. Public questions about these
        terms are welcome as an issue on{" "}
        <a href="https://github.com/Xaxis/cohold/issues">Cohold&apos;s code page</a>.
      </>,
    ],
  },
];

export default function TermsPage() {
  let n = 0;
  return (
    <div className="wrap tm">
      <header className="tm-head">
        <p className="kicker">Terms</p>
        <h1>The terms, set out like a charter</h1>
        <p className="lede">
          Short, plain and numbered, like the charters signed here. They cover what Cohold is and
          isn&apos;t, your keys, what signing makes public, and what happens if Cohold goes away.
        </p>
        <p className="small muted">Last changed {UPDATED}.</p>
      </header>
      <Spy nav=".tm-toc" />
      <nav className="tm-toc" aria-label="Sections">
        <ol>
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`}>{s.title}</a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="tm-paper">
        <div className="charter">
          {SECTIONS.map((s) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}>
              <h3 id={`${s.id}-h`}>{s.title}</h3>
              <ol>
                {s.clauses.map((c) => {
                  n += 1;
                  return (
                    <li key={n}>
                      <span className="n">{n}</span>
                      {c}
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
