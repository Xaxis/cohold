import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "Records, signatures, Bitcoin anchors and the fold: how Cohold makes ownership checkable by anyone.",
};

const REPO = "https://github.com/Xaxis/cohold";

export default function How() {
  return (
    <article className="narrow doc">
      <p className="kicker">How it works</p>
      <h1>
        Ownership as <em>signed records</em>
      </h1>
      <p className="lede">
        Cohold keeps no balance and no database of who owns what. It keeps records, each signed by
        the people it binds, and anyone can rebuild the whole venture from them.
      </p>

      <h2>Records</h2>
      <p>
        A venture is a chain of records. The first, the <em>formation</em>, names the founders,
        their shares and vesting, and the charter. After it come issues of new shares, proposals,
        their resolutions, milestones, key changes and resignations, each pointing at the one
        before. Ballots and updates hang off the side. Every record is canonical JSON: the same
        content always has the same bytes, and its id is the SHA-256 of those bytes.
      </p>

      <h2>Signatures</h2>
      <p>
        Each signature is an <a href="https://github.com/orangecheck/oc-stamp-protocol">OC Stamp</a>
        : a short statement naming the record&apos;s hash, signed with a Bitcoin key under BIP-322.
        Your key is derived from your passkey in your browser, so it can be made again on any device
        your passkey syncs to, and Cohold only ever sees its address. You can use your own wallet
        instead.
      </p>

      <h2>Bitcoin anchors</h2>
      <p>
        Each signature, not just each record, is timestamped through OpenTimestamps, so nobody can
        sign several versions early and pick the convenient one later. Vesting, founder terms and
        vote deadlines are all measured in blocks.
      </p>

      <h2>The witness</h2>
      <p>
        An anchor proves a signature existed by some block, not that anyone else could see it then.
        So each charter names a witness: the host that publishes the venture&apos;s records,
        cohold.space here. The witness lists every signature it publishes in a signed checkpoint,
        chained to the one before and anchored like any signature. A signature counts from the later
        of its own anchor and the checkpoint that lists it, so a ballot or entry signed in private
        and shown later counts only from then, and cannot undo a vote already resolved.
      </p>
      <p>
        The witness holds no key that signs records, so it cannot forge one. To backdate one it
        would have to sign two checkpoints after the same one, which anyone can show, or list a
        signature it keeps hidden, which every venture page flags as unpublished while it stays
        hidden. It checkpoints at least daily; if it goes silent for longer than the charter allows
        (a week by default), it stops counting, and signatures count from their anchors alone from
        then on. Its key is at <a href="/api/witness">/api/witness</a>.
      </p>

      <h2>Who must sign what</h2>
      <ul>
        <li>Forming a venture: every founder, and everyone receiving shares.</li>
        <li>
          Issuing shares: the registrar (by default, a majority of the seated founders) and each new
          holder, plus a passed vote if the charter requires one.
        </li>
        <li>
          Opening a vote: any owner or seated founder. Recording its result: anyone; the rules check
          the count.
        </li>
        <li>
          A ballot: the voter. Their first ballot counts, and only if anchored and listed by the
          witness before the close.
        </li>
      </ul>

      <h2>The fold</h2>
      <p>
        One function turns the records into the venture as of any block: who holds what, what has
        vested, who holds a seat, how each vote stands. It is the same code on the server, in your
        browser on every venture page, and in the command-line verifier. Its result hashes to a
        state root; equal roots mean the same owners, seats, votes and charter.
      </p>

      <h2>Check it yourself</h2>
      <pre className="term">
        <span className="p">$ </span>git clone {REPO}
        {"\n"}
        <span className="p">$ </span>cd cohold && pnpm install{"\n"}
        <span className="p">$ </span>node verify/cli.ts https://cohold.space/v/&lt;venture&gt;
      </pre>
      <p>
        Or use <Link href="/verify">the verifier</Link> in your browser. The specs, test vectors and
        threat model are in the <a href={`${REPO}/tree/main/docs`}>docs</a>.
      </p>
    </article>
  );
}
