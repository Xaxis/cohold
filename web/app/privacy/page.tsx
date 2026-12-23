import type { Metadata } from "next";
import Link from "next/link";
import { CONTACT_EMAIL } from "@/lib/contact";
import { type Flow, PrivacyMap } from "./PrivacyMap";

export const metadata: Metadata = {
  title: "Privacy",
  description:
    "What stays on your device, what Cohold keeps, and what anyone else hears, drawn as rings: no cookies for counting, no keys on the server.",
};

const FLOWS: Flow[] = [
  {
    id: "keys",
    who: "Your keys",
    ring: 0,
    at: 0,
    gets: "Your passkey, and the Bitcoin signing key made from it.",
    why: "Your device makes the key from your passkey each time you sign. Cohold never sees it, so it can never sign for you or lose it to a breach.",
  },
  {
    id: "account",
    who: "Your account",
    ring: 1,
    at: 300,
    gets: "The name you sign with; your email, if you sign in by email; your public keys; your sessions, stored only as fingerprints that can't be used as cookies.",
    why: "To know who is who across devices, and to show your name on what you sign.",
  },
  {
    id: "register",
    who: "The register",
    ring: 1,
    at: 60,
    gets: "Every record you sign, with your public key and signature. It is public and permanent.",
    why: "That is the point: anyone can check who owns what without trusting Cohold.",
  },
  {
    id: "guard",
    who: "Abuse limits",
    ring: 1,
    at: 180,
    gets: "The first part of your IP address (your network, not your device) and your browser's name, kept with each session and sign-in.",
    why: "To slow down guessing and mass sign-ups, and to let you see where you're signed in.",
  },
  {
    id: "oc",
    who: "orangecheck",
    ring: 2,
    at: 330,
    gets: "A random id Cohold made for you, and nothing else: no email, no name. If you sign in with orangecheck, Cohold gets an id for you there, not your address.",
    why: "So every account has an orangecheck identity you can claim, or ignore.",
  },
  {
    id: "mail",
    who: "Resend",
    ring: 2,
    at: 30,
    gets: "Your email address and the sign-in code in the message.",
    why: "It delivers the email.",
    when: "Only when you ask for a code.",
  },
  {
    id: "chain",
    who: "Bitcoin",
    ring: 2,
    at: 90,
    gets: "Fingerprints of signed records, through OpenTimestamps calendars. Nothing about you.",
    why: "So a record's date is fixed by Bitcoin's clock, not by Cohold's.",
  },
  {
    id: "count",
    who: "Visit counts",
    ring: 2,
    at: 150,
    gets: "The page you opened and where you came from. No cookies, nothing stored on your device; your IP address makes a daily anonymous count and is never stored.",
    why: "So Atypic, which runs Cohold, knows which pages people use. Invitation links and drafts are never counted.",
    when: "Open any page with ?ov_ignore=1 and this browser is never counted again.",
  },
  {
    id: "explorer",
    who: "Block explorers",
    ring: 2,
    at: 210,
    gets: "A request for Bitcoin block headers, from your own browser: they see your IP address, not what you're checking.",
    why: "So the verifier reads Bitcoin directly instead of trusting Cohold's word for it.",
    when: "Only while you verify a venture.",
  },
  {
    id: "host",
    who: "Hosting",
    ring: 2,
    at: 270,
    gets: "Vercel serves the pages and Supabase stores the database, on Cohold's behalf.",
    why: "Someone has to run the computers; neither may use your data for anything else.",
  },
];

export default function PrivacyPage() {
  return (
    <div className="wrap pv">
      <header className="pv-head">
        <p className="kicker">Privacy</p>
        <h1>What leaves your hands</h1>
        <p className="lede">
          Your keys never leave your device. Cohold keeps what it needs to know who signed what, and
          makes that part public on purpose. Choose a part to see exactly what it gets.
        </p>
        <p className="small muted">
          Cohold is made and run by Atypic, a software business based in Alaska, United States. For
          a privacy request, write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
      </header>

      <PrivacyMap flows={FLOWS} />

      <section className="pv-ledger" aria-labelledby="pv-public">
        <div className="pv-col">
          <span className="stamp seal">Public</span>
          <h2 id="pv-public">On the register, for good</h2>
          <ul>
            <li>Records you sign: charters, votes, resolutions.</li>
            <li>The name and public key you sign them with.</li>
            <li>Shares and seats, as the records add them up.</li>
          </ul>
          <p className="hint">
            A register people can check has to be readable. Signed records can't be taken back, only
            answered by later records.
          </p>
        </div>
        <div className="pv-col">
          <span className="stamp ink">Private</span>
          <h2>Kept private</h2>
          <ul>
            <li>Your email address.</li>
            <li>Drafts you haven't signed, and invitation links.</li>
            <li>Where and when you sign in.</li>
          </ul>
          <p className="hint">
            Only Atypic, which runs Cohold, can look these up, to help you or to stop abuse. Cookies
            only keep you signed in and guard sign-in codes; nothing follows you to other sites.
          </p>
        </div>
      </section>

      <section className="pv-choices" aria-labelledby="pv-choose">
        <h2 id="pv-choose">Your choices</h2>
        <ol>
          <li>
            <b>Join without an email.</b> A passkey alone makes your account and your key.{" "}
            <Link href="/signin">Sign in</Link>
          </li>
          <li>
            <b>Claim or ignore your orangecheck identity.</b> It's on{" "}
            <Link href="/key">your key</Link> page.
          </li>
          <li>
            <b>Connect an app, or don't.</b> An app you connect (Claude, ChatGPT) gets what you let
            it read and can prepare records for you, never sign them. See and disconnect it on{" "}
            <Link href="/key#apps">your key</Link> page.
          </li>
          <li>
            <b>Don't be counted.</b> <a href="/?ov_ignore=1">Open Cohold with ?ov_ignore=1</a> once
            and this browser stays out of the visit counts.
          </li>
          <li>
            <b>Delete your account.</b> At the foot of <Link href="/key#delete">your key</Link>{" "}
            page. Cohold forgets your email and name, which keys are yours, your sessions, drafts,
            connected apps and sign-in history, and deletes the orangecheck identity it made for you
            unless you claimed it. If you signed in by email, a receipt goes there. Can&apos;t sign
            in to do it? Write to <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
          </li>
          <li>
            <b>Read the code.</b> Everything here is in the{" "}
            <a href="https://github.com/Xaxis/cohold">open source</a>, including the{" "}
            <a href="https://github.com/Xaxis/cohold/blob/main/docs/THREAT_MODEL.md">
              threat model
            </a>
            .
          </li>
        </ol>
        <p className="hint">
          Deleting can't reach the register: records you signed stay there, public and permanent,
          because anyone may already hold a copy. So put nothing private in a record.
        </p>
      </section>
    </div>
  );
}
