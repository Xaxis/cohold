import { defaultCharter, explain, stateRootOf, type VentureState } from "@cohold/protocol";
import Link from "next/link";
import { fmt, short } from "@/components/format";
import { Reveal } from "@/components/Reveal";
import { RuleGlyph } from "@/components/RuleGlyph";
import { PILOT_ENDS } from "@/lib/pricing";
import { getViewer } from "@/server/auth/viewer";
import { ventureView } from "@/server/register/store";
import { findVenture, listedVentures } from "@/server/ventures";
import { AgentDesk } from "./_landing/AgentDesk";
import { Replay } from "./_landing/Replay";
import { RuleBench } from "./_landing/RuleBench";
import { Tamper } from "./_landing/Tamper";
import { TimeMachine } from "./_landing/TimeMachine";
import { StartVenture } from "./home/StartVenture";

/** What the verifier prints for a venture, in its own words (verify/cli.ts), for the replay. */
function verifierLines(
  s: VentureState,
  root: string,
  records: { id: string; stamps: { address: string; anchor: number | null }[] }[],
  tip: number,
): string[] {
  const stamps = records.flatMap((r) => r.stamps.map((x) => ({ id: r.id, ...x })));
  const out = [
    `records: ${String(records.length)}, signatures: ${String(stamps.length)}, anchored: ${String(stamps.filter((x) => x.anchor !== null).length)}`,
    ...stamps
      .slice(0, 3)
      .map(
        (x) =>
          `  ${x.id.slice(0, 12)} ${short(x.address, 6)} ${x.anchor === null ? "unanchored" : `anchored at ${fmt(x.anchor)}`}`,
      ),
  ];
  if (stamps.length > 3)
    out.push(`  … ${String(stamps.length - 3)} more, each checked against its block`);
  out.push("", `Confirmed by Bitcoin as of block ${fmt(tip)}:`);
  out.push(
    `  ${s.name}: ${fmt(s.totals.outstanding)} shares, ${fmt(s.totals.votes)} votes, charter v${String(s.charter.version)}`,
  );
  for (const h of s.holders)
    out.push(
      `  ${(h.names[0] ?? "").padEnd(12)} ${fmt(h.outstanding).padStart(11)} shares  ${(h.votes_bp / 100).toFixed(2)}% of votes`,
    );
  for (const p of s.proposals.slice(-1))
    out.push(
      `  vote: ${p.body.title}: ${p.status}${p.status === "resolved" ? (p.passed ? ", passed" : ", failed") : ""}`,
    );
  if (s.witness)
    out.push(
      `  witness: ${short(s.witness.address, 6)}, ${fmt(s.witness.checkpoints)} checkpoint(s)`,
    );
  out.push(`  state root: ${root}`);
  return out;
}

/** The venture the landing shows: the demo, or the newest listed one. */
async function showcase() {
  try {
    const v = (await findVenture("demo-co")) ?? (await listedVentures(1))[0];
    if (!v) return null;
    const view = await ventureView(v.id);
    if (!view) return null;
    const confirmedRoot = stateRootOf(view.confirmed);
    return {
      v,
      view,
      confirmedRoot,
      lines: verifierLines(view.confirmed, confirmedRoot, view.records, view.tip),
    };
  } catch {
    return null;
  }
}

const FALLBACK = "c0401d0000000000000000000000000000000000000000000000000000000000";

export default async function Landing() {
  const [viewer, shown] = await Promise.all([getViewer().catch(() => undefined), showcase()]);
  const now = Date.now();
  const tip = shown?.view.tip ?? 980_000;
  const charter = defaultCharter();
  const said = new Map(explain(charter).map((s) => [s.path, s.text]));
  const id = shown?.v.id ?? FALLBACK;
  const entries = shown?.view.now.entries.filter((e) => e.status === "applied") ?? [];
  const start = viewer ? (
    <StartVenture className="btn primary big" />
  ) : (
    <Link className="btn primary big" href="/signin?next=/home">
      Start a venture <span className="arrow">→</span>
    </Link>
  );

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="wrap hero-grid">
          <div className="hero-copy">
            {/* An outside uptime check reads this exact sentence as proof the home page works: it
                is the one text only a working home page carries. Reword it only after the owner's
                monitoring is told the new words, or the site is reported down. */}
            <h1 id="hero-title">The cap table nobody can quietly edit.</h1>
            <p className="lede">
              Cohold keeps a venture&apos;s shares, charter and votes as records its owners sign
              with Bitcoin keys. Anyone can rebuild them from scratch, and one changed share breaks
              the seal.
            </p>
            <div className="row">
              {start}
              <Link className="btn big" href="/verify">
                Verify a venture
              </Link>
            </div>
          </div>
          {shown ? (
            <Tamper
              state={shown.view.confirmed}
              signedRoot={shown.confirmedRoot}
              formed={shown.view.now.formed ?? tip}
              tip={tip}
              slug={shown.v.slug}
            />
          ) : null}
        </div>
      </section>

      <section className="section" aria-labelledby="charter-title">
        <div className="wrap">
          <Reveal className="intro split">
            <h2 id="charter-title">Rules everyone signs, founders too.</h2>
            <p className="lede">
              Every venture starts from defaults that protect the people who back it. Each rule
              reads as a sentence and is the very field the software enforces. Try weakening one.
            </p>
          </Reveal>
          <Reveal>
            <RuleBench />
          </Reveal>
        </div>
      </section>

      <section className="vault band section clock-band" aria-labelledby="clock-title">
        <div className="wrap">
          <Reveal className="intro">
            <h2 id="clock-title">Time runs on Bitcoin blocks.</h2>
            <p className="lede">
              Vesting, founder terms and vote deadlines count blocks, not dates, so nobody can
              stretch a deadline or backdate a grant. Drag through four years of a young venture.
            </p>
          </Reveal>
          <Reveal>
            <TimeMachine tip={tip} now={now} />
          </Reveal>
        </div>
      </section>

      <section className="section" aria-labelledby="agent-title">
        <div className="wrap agent-grid">
          <Reveal className="intro">
            <h2 id="agent-title">Your assistant drafts. Only your key signs.</h2>
            <p className="lede">
              Connect Claude, ChatGPT or any MCP client to your account. It can read your registers,
              draft a charter, open a vote or prepare a ballot. Nothing it prepares binds anyone
              until you sign it on your own device.
            </p>
            <p className="agent-url">
              <span className="label">Connect at</span>
              <code>https://cohold.space/mcp</code>
            </p>
            <p className="agent-how">
              <Link href="/connect">Step by step for Claude, ChatGPT and others →</Link>
            </p>
          </Reveal>
          <Reveal>
            <AgentDesk
              venture={shown?.v.name ?? "Demo Co."}
              rule={said.get("decisions.general") ?? ""}
              glyph={<RuleGlyph rule={charter.decisions.general} size={132} />}
              id={entries.find((e) => e.type === "proposal")?.id ?? id}
            />
          </Reveal>
        </div>
      </section>

      <section className="vault band section verify-band" aria-labelledby="verify-title">
        <div className="wrap">
          <Reveal className="intro split">
            <h2 id="verify-title">If Cohold disappears, nothing changes.</h2>
            <p className="lede">
              The same open code runs on our server, in your browser and on your own machine. It
              checks every signature against its Bitcoin block, then folds the records into one
              state root. Switch Cohold off and run it again.
            </p>
          </Reveal>
          {shown ? (
            <Replay lines={shown.lines} root={shown.confirmedRoot} slug={shown.v.slug} />
          ) : null}
        </div>
      </section>

      <section className="closing" aria-labelledby="close-title">
        <div className="wrap closing-in">
          <h2 id="close-title">Put your venture on the record.</h2>
          <div className="closing-side">
            <p className="lede">
              Draft a charter, invite your co-founders, sign. The register you make is yours to
              keep, with or without us.
            </p>
            <div className="row">
              {start}
              {shown ? (
                <Link className="btn big" href={`/v/${shown.v.slug}`}>
                  Open {shown.v.name}
                </Link>
              ) : null}
            </div>
            <p className="closing-price">
              Free for everyone until {PILOT_ENDS}. After that, free up to 25 owners, then one flat
              price per venture, never a cut of what you raise. <Link href="/pricing">Pricing</Link>
            </p>
          </div>
        </div>
        <div className="wrap">
          <p className="closing-note">
            Today Cohold runs a venture&apos;s ownership and governance: charters, founder shares,
            vesting and binding votes. Selling shares to outside investors comes next. It needs a
            securities exemption and a legal partner, and we won&apos;t cut that corner.
          </p>
        </div>
      </section>
    </>
  );
}
