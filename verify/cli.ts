#!/usr/bin/env node
/**
 * cohold-verify: checks a venture without trusting Cohold.
 *
 *   node verify/cli.ts https://cohold.space/v/acme-labs
 *   node verify/cli.ts ./acme-labs.cohold.json --at 940000
 *
 * It downloads (or reads) the venture's bundle, verifies every OC Stamp signature (BIP-322) and
 * every OpenTimestamps proof against Bitcoin block headers, then folds the records into the cap
 * table, founder seats and votes. Each block header must carry real proof of work, and by default
 * mempool.space and blockstream.info must both return it; --headers names one Esplora API to use
 * instead (your own node's, ideally). Exit status 1 means something did not verify: a record or
 * signature, an anchor proof that doesn't check out, or a witness that lists signatures the bundle
 * leaves out. A proof still waiting for its block is not a failure.
 */
import { readFile } from "node:fs/promises";
import {
  checkedHeaderSource,
  DEFAULT_HEADER_APIS,
  fold,
  otsAnchorCheck,
  stateRootOf,
  type VentureState,
  verifyBundle,
} from "@cohold/protocol";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const atArg = flag("--at");
const headersUrl = flag("--headers");
const source = args[0];
const USAGE =
  "usage: cohold-verify <venture url | bundle file> [--at <height>] [--headers <esplora api>]";
if (!source) {
  console.error(USAGE);
  process.exit(2);
}
/** A block height, or null: a page of HTML or a typo must never become NaN in the fold. */
const height = (t: string): number | null => (/^\d{1,8}$/.test(t.trim()) ? Number(t) : null);
if (atArg !== undefined && height(atArg) === null) {
  console.error(`--at takes a block height, not "${atArg}"\n${USAGE}`);
  process.exit(2);
}

async function load(src: string): Promise<unknown> {
  if (/^https?:\/\//.test(src)) {
    const url = src.endsWith(".json") ? src : `${src.replace(/\/+$/, "")}/bundle.json`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} answered ${String(r.status)}`);
    return r.json();
  }
  return JSON.parse(await readFile(src, "utf8"));
}

/** The chain tip: from --headers alone, or the lower of the default explorers' answers. */
async function tip(): Promise<number> {
  const heights = await Promise.all(
    (headersUrl ? [headersUrl] : DEFAULT_HEADER_APIS).map(async (api) => {
      const r = await fetch(`${api}/blocks/tip/height`);
      const h = r.ok ? height(await r.text()) : null;
      if (h === null) throw new Error(`could not read the chain tip from ${api}`);
      return h;
    }),
  );
  return Math.min(...heights);
}

const n = (x: number) => x.toLocaleString("en-US");
const pct = (bp: number) => `${(bp / 100).toFixed(2)}%`;

function print(title: string, s: VentureState) {
  console.log(`\n${title}`);
  console.log(
    `  ${s.name}: ${n(s.totals.outstanding)} shares, ${n(s.totals.votes)} votes, charter v${String(s.charter.version)}`,
  );
  console.log(`  venture id: ${s.venture}`);
  for (const h of s.holders)
    console.log(
      `  ${h.address}  ${(h.names[0] ?? "").padEnd(18)} ${n(h.outstanding).padStart(14)} shares  ${n(h.vested).padStart(14)} vested  ${pct(h.votes_bp).padStart(8)} of votes`,
    );
  for (const seat of s.seats)
    console.log(
      `  seat: ${seat.name} (${seat.status}), term ${String(seat.term)} ends at ${n(seat.term_end)}`,
    );
  for (const p of s.proposals)
    console.log(
      `  vote: ${p.body.title}: ${p.status}${p.status === "resolved" ? (p.passed ? ", passed" : ", failed") : ""} (yes ${n(p.tally.yes)}, no ${n(p.tally.no)}, abstain ${n(p.tally.abstain)} of ${n(p.tally.total)})`,
    );
  const w = s.witness;
  console.log(
    !w
      ? "  witness: none, so a record kept private and shown later can change this state"
      : `  witness: ${w.address}, ${n(w.checkpoints)} checkpoint(s)${w.last === null ? "" : `, the last at ${n(w.last)}`}${w.silent_from === null ? "" : `, silent since ${n(w.silent_from)}`}${w.waiting ? `, ${n(w.waiting)} signature(s) waiting to be listed` : ""}${w.unpublished ? `; WARNING: it lists ${n(w.unpublished)} signature(s) these records do not include` : ""}`,
  );
  for (const i of s.issues)
    console.log(`  refused: ${i.type} ${i.record.slice(0, 12)}: ${i.reason}`);
  console.log(`  state root: ${stateRootOf(s)}`);
}

try {
  const bundle = await load(source);
  const rep = await verifyBundle(
    bundle,
    otsAnchorCheck(checkedHeaderSource(headersUrl ? { baseUrl: headersUrl } : {})),
  );
  const sigs = Object.values(rep.signatures).flat();
  console.log(
    `records: ${String(rep.records.length)}, signatures: ${String(sigs.length)}, anchored: ${String(sigs.filter((x) => x.anchor !== null).length)}`,
  );
  for (const [id, list] of Object.entries(rep.signatures))
    for (const x of list)
      console.log(
        `  ${id.slice(0, 12)} ${x.address} ${x.anchor === null ? `unanchored (${x.anchorNote})` : `anchored at ${n(x.anchor)}`}`,
      );
  for (const p of rep.problems) console.log(`PROBLEM ${p.record ?? ""} ${p.reason}`);
  for (const f of rep.anchorFailures)
    console.log(`PROBLEM ${f.record} ${f.address}: its anchor could not be confirmed (${f.note})`);
  const at = atArg !== undefined ? (height(atArg) as number) : await tip();
  const confirmed = fold(rep.records, { at, provisional: false });
  print(`Confirmed by Bitcoin as of block ${n(at)}:`, confirmed);
  const provisional = fold(rep.records, { at, provisional: true });
  print("Counting signatures still waiting for an anchor or the witness:", provisional);
  // The witness has listed signatures this bundle leaves out: records are being withheld.
  const withheld = Math.max(
    confirmed.witness?.unpublished ?? 0,
    provisional.witness?.unpublished ?? 0,
  );
  if (withheld) console.log(`PROBLEM the witness lists ${n(withheld)} signature(s) missing here`);
  const failed = rep.problems.length + rep.anchorFailures.length + (withheld ? 1 : 0);
  console.log(failed ? "\nDid not verify." : "\nVerified.");
  process.exit(failed ? 1 : 0);
} catch (e) {
  console.error(`could not verify: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
