import { defaultCharter, explain } from "@cohold/protocol";
import Link from "next/link";
import { getViewer } from "@/server/auth/viewer";
import { StartVenture } from "./home/StartVenture";

const POINTS = [
  {
    title: "One charter binds everyone",
    text: "Founders sign the same rules as everyone who backs them. Their seats run for terms that lapse unless owners renew them, and owners can remove them. What a founder keeps when they leave is written down before day one.",
  },
  {
    title: "Checkable by anyone",
    text: "Every share, seat and vote is a record its owners signed with a Bitcoin key and timestamped on Bitcoin. Download the records and rebuild the cap table yourself, with open code. If Cohold disappears, the register doesn't.",
  },
  {
    title: "Never custodial",
    text: "Your signing key is made from your passkey, on your device. Cohold never sees it and never holds anyone's money. Nothing changes hands until the people it belongs to sign.",
  },
  {
    title: "Plain words are the rules",
    text: "Every rule in a charter reads as a sentence anyone can follow. The rules on ownership, seats and votes are the same ones the software enforces, and the page marks the few the company keeps itself. Dangerous clauses are flagged before anyone signs them.",
  },
];

export default async function Landing() {
  const viewer = await getViewer().catch(() => undefined);
  const sample = explain(defaultCharter())
    .filter((s) => ["founders", "decisions"].includes(s.section))
    .slice(0, 6);
  return (
    <div className="wrap">
      <section className="hero">
        <p className="kicker">Ownership you can check</p>
        <h1>Own what you back. Govern what you own.</h1>
        <p className="lede">
          Cohold is where a venture&apos;s ownership lives: a signed charter that binds founders
          too, a cap table built from signed records, and share-weighted votes that count
          themselves. Anyone can verify all of it against Bitcoin.
        </p>
        <div className="row" style={{ marginTop: 24 }}>
          {viewer ? (
            <StartVenture />
          ) : (
            <Link className="btn seal" href="/signin?next=/home">
              Start a venture
            </Link>
          )}
          <Link className="btn" href="/verify">
            Verify a venture
          </Link>
          <Link className="btn ghost" href="/how">
            How it works
          </Link>
        </div>
      </section>

      <div className="points">
        {POINTS.map((p) => (
          <div key={p.title}>
            <h3>{p.title}</h3>
            <p>{p.text}</p>
          </div>
        ))}
      </div>

      <section className="grid two" style={{ alignItems: "start", margin: "48px 0" }}>
        <div>
          <p className="kicker">From the default charter</p>
          <h2>Rules a founder signs up to</h2>
          <p className="muted">
            Every venture starts from defaults that protect the people who back it. Founders can
            change them before signing, and lint shows everyone what changed and why it matters.
          </p>
        </div>
        <div className="card charter">
          <ol>
            {sample.map((s) => (
              <li key={s.path}>{s.text}</li>
            ))}
          </ol>
        </div>
      </section>

      <section className="card stack" style={{ margin: "48px 0" }}>
        <h2>How a venture forms</h2>
        <ol className="timeline">
          <li className="done">
            <strong>Draft the charter.</strong> Name the venture, set founder shares and vesting,
            and pick who decides what. The charter reads back in plain words as you go.
          </li>
          <li className="done">
            <strong>Invite your co-founders.</strong> Each makes a signing key from a passkey in a
            few seconds. No seed phrase, no wallet to install.
          </li>
          <li className="done">
            <strong>Everyone signs the same bytes.</strong> Each founder sees exactly what their key
            signs. Nothing binds anyone until the last founder signs.
          </li>
          <li className="next">
            <strong>Bitcoin dates it.</strong> Each signature is timestamped through OpenTimestamps.
            Vesting, terms and vote deadlines all run on block height.
          </li>
        </ol>
      </section>

      <p className="note small">
        Today Cohold runs a venture&apos;s ownership and governance: charters, founder shares,
        vesting and binding votes. Selling shares to outside investors comes next. It needs a
        securities exemption and a legal partner, and we won&apos;t cut that corner.
      </p>
    </div>
  );
}
