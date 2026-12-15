import { defaultCharter, explain, stateRootOf, type VentureState } from "@cohold/protocol";
import Link from "next/link";
import { Certificate, type CertOwner } from "@/components/Certificate";
import { fmt, short } from "@/components/format";
import { Reveal } from "@/components/Reveal";
import { RuleGlyph } from "@/components/RuleGlyph";
import { Seal } from "@/components/Seal";
import { PILOT_ENDS } from "@/lib/pricing";
import { ruleCounts } from "@/lib/votes";
import { getViewer } from "@/server/auth/viewer";
import { ventureView } from "@/server/register/store";
import { findVenture, listedVentures } from "@/server/ventures";
import { AgentDesk } from "./_landing/AgentDesk";
import { BindArt, FoldArt, KeepArt, KeyArt, TermArt, WordsArt } from "./_landing/Art";
import { Replay } from "./_landing/Replay";
import { Story } from "./_landing/Story";
import { TimeMachine } from "./_landing/TimeMachine";
import { StartVenture } from "./home/StartVenture";

const TYPE_WORDS: Record<string, string> = {
  formation: "Formed",
  issue: "Shares issued",
  proposal: "Vote opened",
  resolution: "Vote resolved",
  milestone: "Milestone met",
  rekey: "Key changed",
  resign: "Founder resigned",
};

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
    const seated = new Set(
      view.now.seats.filter((x) => x.status === "seated").map((x) => x.address),
    );
    const owners: CertOwner[] = view.now.holders.map((h) => ({
      name: h.names[0] ?? short(h.address, 6),
      address: h.address,
      shares: h.outstanding,
      founder: seated.has(h.address),
    }));
    return {
      v,
      view,
      owners,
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
  const owners: CertOwner[] = shown?.owners ?? [
    {
      name: "Ada Founder",
      address: "bc1pada000000000000000000000000000",
      shares: 6_000_000,
      founder: true,
    },
    {
      name: "Ben Founder",
      address: "bc1pben000000000000000000000000000",
      shares: 4_000_000,
      founder: true,
    },
  ];
  const founders = owners.filter((o) => o.founder);
  const total = owners.reduce((n, o) => n + o.shares, 0);
  const entries = shown?.view.now.entries.filter((e) => e.status === "applied") ?? [];
  const start = viewer ? (
    <StartVenture />
  ) : (
    <Link className="btn seal big" href="/signin?next=/home">
      Start a venture <span className="arrow">→</span>
    </Link>
  );
  const rules = [
    {
      key: "founders.term_blocks",
      title: "Seats are for a term",
      art: (
        <TermArt
          term={charter.founders.term_blocks}
          window={charter.founders.renewal_window_blocks}
        />
      ),
    },
    {
      key: "founders.renewal_window_blocks",
      title: "Owners renew them",
      rule: charter.decisions.founder_renew,
    },
    {
      key: "decisions.founder_remove",
      title: "Owners can remove a founder",
      rule: charter.decisions.founder_remove,
    },
    {
      key: "founders.on_leave",
      title: "Leaving is written down",
      art: <KeepArt accelerate={charter.founders.accelerate_on_removal_without_cause_bp} />,
    },
    {
      key: "decisions.amend",
      title: "The charter is hard to bend",
      rule: charter.decisions.amend,
    },
    {
      key: "decisions.issue",
      title: "No quiet dilution",
      rule: charter.decisions.issue,
    },
  ];

  return (
    <>
      <section className="hero2" aria-labelledby="hero-title">
        <div className="hero-bg" aria-hidden="true">
          <Seal hex={id} size={1000} label="COHOLD" turning mono detail={0.8} />
        </div>
        <div className="wrap">
          <p className="live">
            <i aria-hidden="true" /> On Bitcoin&apos;s clock · block {fmt(tip)}
          </p>
          <h1 id="hero-title" className="hero-title">
            Own what you back.
            <br />
            <em>Govern</em> what you own.
          </h1>
          <div className="hero-grid">
            <div className="hero-copy">
              <p className="lede">
                A venture&apos;s charter, cap table and votes, kept as records its owners sign with
                Bitcoin keys. Founders are bound by the same rules as everyone else, and anyone can
                rebuild every line to check it.
              </p>
              <div className="row">
                {start}
                <Link className="btn big" href="/verify">
                  Verify a venture
                </Link>
              </div>
              <dl className="hero-facts">
                <div>
                  <dt>Custody</dt>
                  <dd>none, ever</dd>
                </div>
                <div>
                  <dt>Clock</dt>
                  <dd>Bitcoin blocks</dd>
                </div>
                <div>
                  <dt>Verifier</dt>
                  <dd>open source</dd>
                </div>
              </dl>
            </div>
            <div className="hero-cert">
              <Certificate
                id={id}
                name={shown?.v.name ?? "Demo Co."}
                tagline={null}
                formed={shown?.view.now.formed ?? tip}
                owners={owners}
                turning
                className="lean"
              />
              {shown ? (
                <p className="hero-cap">
                  A live certificate: <Link href={`/v/${shown.v.slug}`}>{shown.v.name}</Link>, drawn
                  from its register right now.
                </p>
              ) : null}
            </div>
          </div>
        </div>
        {entries.length ? (
          <div className="ticker" aria-hidden="true">
            <div className="ticker-run">
              {[0, 1].map((k) => (
                <span key={k} className="ticker-set">
                  {[...entries, ...entries, ...entries].map((e, i) => (
                    <span key={`${e.id}-${String(i)}`} className="tick-item">
                      <Seal hex={e.id} size={22} />
                      <b>{TYPE_WORDS[e.type] ?? e.type}</b>
                      <span className="block">block {fmt(e.effective ?? 0)}</span>
                      <code>{e.id.slice(0, 10)}</code>
                    </span>
                  ))}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <section className="section" aria-labelledby="why-title">
        <div className="wrap">
          <Reveal className="section-head">
            <p className="kicker">What changes</p>
            <h2 id="why-title">
              A cap table nobody can <em>quietly edit</em>
            </h2>
          </Reveal>
          <div className="bento">
            <Reveal className="tile wide">
              <BindArt />
              <div className="tile-text">
                <h3>One charter binds everyone</h3>
                <p>
                  Founders sign the same rules as everyone who backs them. Their seats run for
                  terms, owners renew them or not, and what a founder keeps on leaving is written
                  down before day one.
                </p>
              </div>
            </Reveal>
            <Reveal className="tile" delay={80}>
              <FoldArt ids={entries.map((e) => e.id)} root={shown?.view.root ?? id} />
              <div className="tile-text">
                <h3>Checkable by anyone</h3>
                <p>
                  Every share, seat and vote is a signed record. Fold them and you get one state
                  root, on any machine. If Cohold disappears, the register doesn&apos;t.
                </p>
              </div>
            </Reveal>
            <Reveal className="tile">
              <KeyArt address={founders[0]?.address ?? owners[0]?.address ?? "bc1p0000000000"} />
              <div className="tile-text">
                <h3>Never custodial</h3>
                <p>
                  Your signing key is made from your passkey, on your device. Cohold never holds a
                  key or a coin, and nothing changes until its owners sign.
                </p>
              </div>
            </Reveal>
            <Reveal className="tile wide" delay={80}>
              <WordsArt />
              <div className="tile-text">
                <h3>Plain words are the rules</h3>
                <p>
                  Each rule reads as a sentence and is the same field the software enforces. The few
                  a company keeps itself are marked, and dangerous ones are flagged before anyone
                  signs.
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="section rules-band" aria-labelledby="rules-title">
        <div className="wrap">
          <Reveal className="section-head">
            <p className="kicker">The default charter</p>
            <h2 id="rules-title">
              Rules you can <em>see</em> before you sign
            </h2>
            <p className="lede">
              Every venture starts from defaults that protect the people who back it. A vote rule is
              drawn as a hundred votes: the outlined ones must at least take part, the filled ones
              must say yes.
            </p>
          </Reveal>
          <div className="rule-grid">
            {rules.map((r, i) => (
              <Reveal key={r.key} className="rule-card" delay={(i % 3) * 70}>
                <div className="rule-art">
                  {r.rule ? (
                    <>
                      <RuleGlyph rule={r.rule} size={112} />
                      <span className="rule-count">
                        <b className="num">{ruleCounts(r.rule).yes}</b>
                        <span>yes, of</span>
                        <b className="num">{ruleCounts(r.rule).cast}</b>
                        <span>taking part</span>
                      </span>
                    </>
                  ) : (
                    r.art
                  )}
                </div>
                <h3>{r.title}</h3>
                <p>{said.get(r.key)}</p>
                <code className="rule-path">{r.key}</code>
              </Reveal>
            ))}
          </div>
          <p className="glyph-key rule-key">
            <span>
              <i /> must say yes
            </span>
            <span>
              <i className="cast" /> must take part
            </span>
            <span>
              <i className="out" /> may stay away
            </span>
          </p>
        </div>
      </section>

      <section className="section" aria-labelledby="clock-title">
        <div className="wrap">
          <Reveal className="section-head">
            <p className="kicker">On Bitcoin&apos;s clock</p>
            <h2 id="clock-title">
              Time is counted in <em>blocks</em>, not promises
            </h2>
            <p className="lede">
              Vesting, founder terms and vote deadlines all run on block height, so no one can
              stretch a deadline or backdate a grant. Drag through four years of a young venture.
            </p>
          </Reveal>
          <Reveal>
            <TimeMachine tip={tip} now={now} />
          </Reveal>
        </div>
      </section>

      <section className="section" aria-labelledby="forms-title">
        <div className="wrap">
          <Reveal className="section-head">
            <p className="kicker">Four steps</p>
            <h2 id="forms-title">How a venture forms</h2>
          </Reveal>
          <Story
            facts={{
              id,
              name: shown?.v.name ?? "Demo Co.",
              formed: shown?.view.now.formed ?? tip,
              founders: founders.map((f) => ({
                name: f.name,
                address: f.address,
                share: total ? `${String(Math.round((f.shares / total) * 100))}%` : "",
              })),
            }}
          />
        </div>
      </section>

      <section className="section agent-band" aria-labelledby="agent-title">
        <div className="wrap agent-grid">
          <Reveal className="section-head">
            <p className="kicker">Your AI, your signature</p>
            <h2 id="agent-title">
              Your assistant drafts. <em>Only your key signs.</em>
            </h2>
            <p className="lede">
              Connect Claude, ChatGPT or any MCP client to your Cohold account. It can read your
              registers, draft a charter, open a vote or prepare a ballot. Nothing it prepares binds
              anyone until you sign it, on your own device.
            </p>
            <p className="agent-url">
              <span className="label">Connect at</span> <code>https://cohold.space/mcp</code>
            </p>
          </Reveal>
          <AgentDesk
            venture={shown?.v.name ?? "Demo Co."}
            rule={said.get("decisions.general") ?? ""}
            glyph={<RuleGlyph rule={charter.decisions.general} size={96} />}
            id={entries.find((e) => e.type === "proposal")?.id ?? id}
          />
        </div>
      </section>

      <section className="vault band section verify-band" aria-labelledby="verify-title">
        <div className="wrap">
          <Reveal className="section-head">
            <p className="kicker">Don&apos;t trust Cohold</p>
            <h2 id="verify-title">
              Rebuild it yourself, <em>bit for bit</em>
            </h2>
            <p className="lede">
              The same open code runs on our server, in your browser on every venture page, and on
              your own machine. It checks every signature against its Bitcoin block, then folds the
              records into one state root. Equal roots, equal seals.
            </p>
          </Reveal>
          {shown ? (
            <Replay lines={shown.lines} root={shown.confirmedRoot} slug={shown.v.slug} />
          ) : null}
        </div>
      </section>

      <section className="section closing" aria-labelledby="close-title">
        <div className="closing-seal" aria-hidden="true">
          <Seal hex={id} size={720} label="COHOLD" mono detail={0.8} />
        </div>
        <div className="wrap closing-in">
          <Reveal>
            <h2 id="close-title">
              Put your venture <em>on the record</em>.
            </h2>
            <p className="lede">
              Draft a charter, invite your co-founders, sign. The register you make is yours to
              keep, with or without us.
            </p>
            <div className="row" style={{ justifyContent: "center" }}>
              {start}
              {shown ? (
                <Link className="btn big" href={`/v/${shown.v.slug}`}>
                  Open {shown.v.name}
                </Link>
              ) : null}
            </div>
            <p className="closing-price">
              Free for everyone until {PILOT_ENDS}. After that, still free up to 25 owners, then one
              flat price per venture, never a cut of what you raise.{" "}
              <Link href="/pricing">See pricing</Link>
            </p>
            <p className="closing-note">
              Today Cohold runs a venture&apos;s ownership and governance: charters, founder shares,
              vesting and binding votes. Selling shares to outside investors comes next. It needs a
              securities exemption and a legal partner, and we won&apos;t cut that corner.
            </p>
          </Reveal>
        </div>
      </section>
    </>
  );
}
