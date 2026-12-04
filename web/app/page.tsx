import { BLOCKS_PER_YEAR, defaultCharter, explain } from "@cohold/protocol";
import Link from "next/link";
import { Ruler } from "@/components/Ruler";
import { Seal } from "@/components/Seal";
import { getViewer } from "@/server/auth/viewer";
import { ventureView } from "@/server/register/store";
import { findVenture, listedVentures } from "@/server/ventures";
import { StartVenture } from "./home/StartVenture";

const PRINCIPLES = [
  {
    title: "One charter binds everyone",
    text: "Founders sign the same rules as everyone who backs them. Their seats run for terms that lapse unless owners renew them, and owners can remove them. What a founder keeps on leaving is written down before day one.",
  },
  {
    title: "Checkable by anyone",
    text: "Every share, seat and vote is a record its owners signed with a Bitcoin key and timestamped on Bitcoin. Download the records and rebuild the cap table yourself. If Cohold disappears, the register doesn't.",
  },
  {
    title: "Never custodial",
    text: "Your signing key is made from your passkey, on your device. Cohold never sees it and never holds anyone's money. Nothing changes hands until the people it belongs to sign.",
  },
  {
    title: "Plain words are the rules",
    text: "Every rule reads as a sentence anyone can follow, and it is the same rule the software enforces. The few the company keeps itself are marked, and dangerous clauses are flagged before anyone signs.",
  },
];

/** A seal for the hero: the demo venture's, or the newest listed one's, cut from its formation. */
async function showcase() {
  try {
    const v = (await findVenture("demo-co")) ?? (await listedVentures(1))[0];
    if (!v) return null;
    const view = await ventureView(v.id);
    return view ? { v, root: view.root, tip: view.tip, owners: view.now.holders.length } : null;
  } catch {
    return null;
  }
}

export default async function Landing() {
  const [viewer, shown] = await Promise.all([getViewer().catch(() => undefined), showcase()]);
  const sample = explain(defaultCharter())
    .filter((s) => ["founders", "decisions"].includes(s.section))
    .slice(0, 6);
  const seal = shown?.v.id ?? "c0401d0000000000000000000000000000000000000000000000000000000000";
  const root = shown?.root ?? seal;
  // An illustration of a founder's first years on Bitcoin's clock, from the default charter.
  const tip = shown?.tip ?? 980_000;
  const f = defaultCharter().founders;
  const start = tip - 30 * 144;
  return (
    <>
      <div className="wrap">
        <section className="hero" aria-labelledby="hero-title">
          <div>
            <p className="kicker">Ownership you can check</p>
            <h1 id="hero-title">
              Own what you back.
              <br />
              <em>Govern</em> what you own.
            </h1>
            <p className="lede">
              Cohold is where a venture&apos;s ownership lives: a signed charter that binds founders
              too, a cap table built from signed records, and share-weighted votes that count
              themselves. Anyone can verify all of it against Bitcoin.
            </p>
            <div className="row">
              {viewer ? (
                <StartVenture />
              ) : (
                <Link className="btn seal" href="/signin?next=/home">
                  Start a venture <span className="arrow">→</span>
                </Link>
              )}
              <Link className="btn" href="/verify">
                Verify a venture
              </Link>
              <Link className="btn ghost" href="/how">
                How it works
              </Link>
            </div>
          </div>
          <figure className="hero-seal" style={{ margin: 0 }}>
            <Seal
              hex={seal}
              size={470}
              label={shown ? shown.v.name.toUpperCase() : "COHOLD"}
              turning
              title={shown ? `${shown.v.name}'s seal` : "A venture's seal"}
            />
            <figcaption>
              {shown ? (
                <>
                  <Link href={`/v/${shown.v.slug}`}>{shown.v.name}</Link>&apos;s seal, cut from
                  record {seal.slice(0, 8)}
                </>
              ) : (
                "Every venture's seal is cut from its own record"
              )}
            </figcaption>
          </figure>
        </section>

        <div className="principles">
          {PRINCIPLES.map((p, i) => (
            <div key={p.title}>
              <span className="roman" aria-hidden="true">
                {["i.", "ii.", "iii.", "iv."][i]}
              </span>
              <h3>{p.title}</h3>
              <p>{p.text}</p>
            </div>
          ))}
        </div>
      </div>

      <section className="section" aria-labelledby="charter-title">
        <div className="wrap split">
          <div className="section-head" style={{ marginBottom: 0 }}>
            <p className="kicker">From the default charter</p>
            <h2 id="charter-title">
              Rules a founder <em>signs up to</em>
            </h2>
            <p className="lede" style={{ fontSize: "1.12rem" }}>
              Every venture starts from defaults that protect the people who back it. Founders can
              change them before signing, and the page shows everyone what changed and why it
              matters, clause by clause, before anyone signs.
            </p>
          </div>
          <div className="sheet charter">
            <ol>
              {sample.map((s, i) => (
                <li key={s.path}>
                  <span className="n">{i + 1}</span>
                  {s.text}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }} aria-labelledby="clock-title">
        <div className="wrap">
          <div className="section-head">
            <p className="kicker">On Bitcoin&apos;s clock</p>
            <h2 id="clock-title">
              Time is counted in <em>blocks</em>, not promises
            </h2>
            <p className="lede" style={{ fontSize: "1.12rem" }}>
              Vesting, founder terms and vote deadlines all run on block height, so no one can
              stretch a deadline or backdate a grant. Every venture page has this ruler: drag it to
              see the company as it stood at any block, or as it will stand if nothing else is
              signed.
            </p>
          </div>
          <div className="ruler" style={{ height: 104 }}>
            <Ruler
              min={start - 120 * 144}
              max={start + 4 * BLOCKS_PER_YEAR + 60 * 144}
              tip={tip}
              labels
              marks={[
                { h: start, kind: "ev", label: "Formed", row: 0 },
                { h: start + BLOCKS_PER_YEAR, kind: "clk", label: "Cliff: first shares vest" },
                {
                  h: start + f.term_blocks - f.renewal_window_blocks,
                  kind: "vote",
                  label: "Renewal vote opens",
                  row: 1,
                },
                { h: start + f.term_blocks, kind: "clk", label: "Term ends unless renewed" },
                { h: start + 4 * BLOCKS_PER_YEAR, kind: "clk", label: "Fully vested", row: 1 },
              ]}
            />
          </div>
          <p className="ruler-legend">
            <span>
              <i /> signed and anchored
            </span>
            <span>
              <i className="clk" /> due on the clock
            </span>
            <span>
              <i className="vote" /> a vote
            </span>
            <span>
              <i className="now" /> now
            </span>
          </p>
        </div>
      </section>

      <section className="vault band section" aria-labelledby="verify-title">
        <div className="wrap split" style={{ alignItems: "center" }}>
          <div>
            <p className="kicker">Don&apos;t trust Cohold</p>
            <h2 id="verify-title" style={{ fontSize: "clamp(1.9rem, 3.6vw, 2.9rem)" }}>
              Rebuild it yourself, <em>bit for bit</em>
            </h2>
            <p className="lede" style={{ fontSize: "1.12rem" }}>
              The same open code runs on our server, in your browser on every venture page, and on
              your own machine. It checks every signature and every Bitcoin anchor, then folds the
              records into one state root. Equal roots mean the same owners, seats, votes and
              charter, and the same seal.
            </p>
            <pre className="term" style={{ marginTop: 24 }}>
              <span className="p">$ </span>git clone https://github.com/Xaxis/cohold{"\n"}
              <span className="p">$ </span>node verify/cli.ts \{"\n"}
              {"    "}https://cohold.space/v/{shown?.v.slug ?? "demo-co"}
            </pre>
          </div>
          <div className="compare" style={{ justifyContent: "center" }}>
            <figure>
              <Seal hex={root} size={190} label="STATE" />
              <figcaption>Cohold&apos;s state root</figcaption>
            </figure>
            <span className="eq" aria-hidden="true">
              =
            </span>
            <figure>
              <Seal hex={root} size={190} label="STATE" />
              <figcaption>The one your machine computes</figcaption>
            </figure>
            <p className="hash" style={{ width: "100%", textAlign: "center", margin: 0 }}>
              {root}
            </p>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="forms-title">
        <div className="wrap">
          <div className="section-head">
            <p className="kicker">Four steps</p>
            <h2 id="forms-title">How a venture forms</h2>
          </div>
          <ol className="steps">
            <li>
              <strong>Draft the charter</strong>
              <p>
                Name the venture, set founder shares and vesting, and pick who decides what. The
                charter reads back in plain words as you go.
              </p>
            </li>
            <li>
              <strong>Invite your co-founders</strong>
              <p>
                Each makes a signing key from a passkey in a few seconds. No seed phrase, no wallet
                to install.
              </p>
            </li>
            <li>
              <strong>Everyone signs the same bytes</strong>
              <p>
                Each founder sees exactly what their key signs. Nothing binds anyone until the last
                founder signs.
              </p>
            </li>
            <li>
              <strong>Bitcoin dates it</strong>
              <p>
                Each signature is timestamped through OpenTimestamps, and a public witness lists it,
                so nothing signed in private can rewrite the register later.
              </p>
            </li>
          </ol>
          <div className="row" style={{ marginTop: 48 }}>
            {viewer ? (
              <StartVenture />
            ) : (
              <Link className="btn seal" href="/signin?next=/home">
                Start a venture <span className="arrow">→</span>
              </Link>
            )}
            {shown ? (
              <Link className="btn" href={`/v/${shown.v.slug}`}>
                Open {shown.v.name}
              </Link>
            ) : null}
          </div>
          <p className="note small" style={{ marginTop: 48, maxWidth: 780 }}>
            Today Cohold runs a venture&apos;s ownership and governance: charters, founder shares,
            vesting and binding votes. Selling shares to outside investors comes next. It needs a
            securities exemption and a legal partner, and we won&apos;t cut that corner.
          </p>
        </div>
      </section>
    </>
  );
}
