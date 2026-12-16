import type { Metadata } from "next";
import Link from "next/link";
import { Seal } from "@/components/Seal";
import { Spy } from "@/components/Spy";
import "./how.css";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "Records, signatures, Bitcoin anchors and the fold: how Cohold makes ownership checkable by anyone.",
};

const REPO = "https://github.com/Xaxis/cohold";

const IDS = [
  "6ff648cc82c2f23e178a9f4c0e1d2b3a4c5d6e7f8091a2b3c4d5e6f708192a3b",
  "20d7573a85c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d",
  "221c43cf30e1f2a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f8091a2b",
];
const ROOT = "bfbbc74b8bfe6480293cc60d266ea738e29f9874baa0a412979f565474421d10";

const PARTS = [
  ["records", "Records"],
  ["signatures", "Signatures"],
  ["anchors", "Bitcoin anchors"],
  ["witness", "The witness"],
  ["who", "Who must sign what"],
  ["fold", "The fold"],
  ["check", "Check it yourself"],
] as const;

function RecordsArt() {
  const kinds = ["formation", "proposal", "resolution"];
  return (
    <div className="how-art recs" aria-hidden="true">
      {IDS.map((id, i) => (
        <span key={id} className="rec">
          <code>
            {`{"type":"${kinds[i] ?? ""}",`}
            <br />
            {i ? ` "prev":"${(IDS[i - 1] ?? "").slice(0, 6)}…",` : ' "charter":{…},'}
            <br />
            {' "height":978618}'}
          </code>
          <span className="rec-id">
            <Seal hex={id} size={28} /> {id.slice(0, 10)}
          </span>
        </span>
      ))}
    </div>
  );
}

function BlocksArt() {
  return (
    <div className="how-art sc-blocks" aria-hidden="true">
      {[978_616, 978_617, 978_618, 978_619, 978_620].map((h) => (
        <span key={h} className={`blk${h === 978_618 ? " hit" : ""}`}>
          <b className="num">{h.toLocaleString("en-US")}</b>
          <small>{h === 978_618 ? "signature anchored" : "block"}</small>
        </span>
      ))}
    </div>
  );
}

function WitnessArt() {
  return (
    <div className="how-art wit" aria-hidden="true">
      {[1, 2, 3].map((n) => (
        <span key={n} className="cp">
          <b>checkpoint {n}</b>
          <small>lists {n + 2} signatures</small>
          <small className="mono">prev: {n === 1 ? "none" : `checkpoint ${String(n - 1)}`}</small>
        </span>
      ))}
    </div>
  );
}

function FoldArt() {
  return (
    <div className="how-art fold" aria-hidden="true">
      <div className="fold-chain">
        {IDS.map((id) => (
          <span key={id} className="fold-rec">
            <Seal hex={id} size={48} />
            <code>{id.slice(0, 6)}</code>
          </span>
        ))}
      </div>
      <span className="fold-arrow">fold</span>
      <span className="fold-root">
        <Seal hex={ROOT} size={110} label="STATE" />
        <code>{ROOT.slice(0, 10)}…</code>
      </span>
    </div>
  );
}

export default function How() {
  return (
    <div className="wrap how">
      <header className="section-head page-head">
        <p className="kicker">How it works</p>
        <h1>Ownership as signed records</h1>
        <p className="lede">
          Cohold keeps no balance and no database of who owns what. It keeps records, each signed by
          the people it binds, and anyone can rebuild the whole venture from them.
        </p>
      </header>
      <div className="how-grid">
        <Spy nav=".how-toc" />
        <nav className="how-toc" aria-label="On this page">
          <ol className="plain">
            {PARTS.map(([id, title], i) => (
              <li key={id}>
                <a href={`#${id}`}>
                  <span className="mono">{String(i + 1).padStart(2, "0")}</span> {title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <article className="doc how-doc">
          <section id="records" className="how-part">
            <h2>Records</h2>
            <RecordsArt />
            <p>
              A venture is a chain of records. The first, the <em>formation</em>, names the
              founders, their shares and vesting, and the charter. After it come issues of new
              shares, proposals, their resolutions, milestones, key changes and resignations, each
              pointing at the one before. Ballots and updates hang off the side. Every record is
              canonical JSON: the same content always has the same bytes, and its id is the SHA-256
              of those bytes.
            </p>
          </section>

          <section id="signatures" className="how-part">
            <h2>Signatures</h2>
            <div className="how-art sigs-art" aria-hidden="true">
              <span className="stamp seal">Ada signed 6ff648cc</span>
              <span className="stamp seal">Ben signed 6ff648cc</span>
            </div>
            <p>
              Each signature is an{" "}
              <a href="https://github.com/orangecheck/oc-stamp-protocol">OC Stamp</a>: a short
              statement naming the record&apos;s hash, signed with a Bitcoin key under BIP-322. Your
              key is derived from your passkey in your browser, so it can be made again on any
              device your passkey syncs to, and Cohold only ever sees its address. You can use your
              own wallet instead.
            </p>
          </section>

          <section id="anchors" className="how-part">
            <h2>Bitcoin anchors</h2>
            <BlocksArt />
            <p>
              Each signature, not just each record, is timestamped through OpenTimestamps, so nobody
              can sign several versions early and pick the convenient one later. Vesting, founder
              terms and vote deadlines are all measured in blocks.
            </p>
          </section>

          <section id="witness" className="how-part">
            <h2>The witness</h2>
            <WitnessArt />
            <p>
              An anchor proves a signature existed by some block, not that anyone else could see it
              then. So each charter names a witness: the host that publishes the venture&apos;s
              records, cohold.space here. The witness lists every signature it publishes in a signed
              checkpoint, chained to the one before and anchored like any signature. A signature
              counts from the later of its own anchor and the checkpoint that lists it, so a ballot
              or entry signed in private and shown later counts only from then, and cannot undo a
              vote already resolved.
            </p>
            <p>
              The witness holds no key that signs records, so it cannot forge one. To backdate one
              it would have to sign two checkpoints after the same one, which anyone can show, or
              list a signature it keeps hidden, which every venture page flags as unpublished while
              it stays hidden. It checkpoints at least daily; if it goes silent for longer than the
              charter allows (a week by default), it stops counting, and signatures count from their
              anchors alone from then on. Its key is at <a href="/api/witness">/api/witness</a>.
            </p>
          </section>

          <section id="who" className="how-part">
            <h2>Who must sign what</h2>
            <ul className="who-list plain">
              <li>
                <b>Forming a venture</b>every founder, and everyone receiving shares.
              </li>
              <li>
                <b>Issuing shares</b>the registrar (by default, a majority of the seated founders)
                and each new holder, plus a passed vote if the charter requires one.
              </li>
              <li>
                <b>Opening a vote</b>any owner or seated founder. Recording its result: anyone; the
                rules check the count.
              </li>
              <li>
                <b>A ballot</b>the voter. Their first ballot counts, and only if anchored and listed
                by the witness before the close.
              </li>
            </ul>
          </section>

          <section id="fold" className="how-part">
            <h2>The fold</h2>
            <FoldArt />
            <p>
              One function turns the records into the venture as of any block: who holds what, what
              has vested, who holds a seat, how each vote stands. It is the same code on the server,
              in your browser on every venture page, and in the command-line verifier. Its result
              hashes to a state root; equal roots mean the same owners, seats, votes and charter.
            </p>
          </section>

          <section id="check" className="how-part">
            <h2>Check it yourself</h2>
            <pre className="shell">
              <span className="p">$ </span>git clone {REPO}
              {"\n"}
              <span className="p">$ </span>cd cohold && pnpm install{"\n"}
              <span className="p">$ </span>node verify/cli.ts https://cohold.space/v/&lt;venture&gt;
            </pre>
            <p>
              Or use <Link href="/verify">the verifier</Link> in your browser. The specs, test
              vectors and threat model are in the <a href={`${REPO}/tree/main/docs`}>docs</a>.
            </p>
          </section>
        </article>
      </div>
    </div>
  );
}
