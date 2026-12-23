/**
 * Drives Phase 1 end to end over HTTP, as two founders with keys made here:
 * join with a key, draft a charter, invite a co-founder, lock it, both sign, open a vote, both
 * vote, record the result. Then it re-verifies the venture's public bundle.
 *
 *   node scripts/smoke.ts http://localhost:4710 "Venture name"
 *
 * Every signature is real, so the venture it makes is a real one: name it as a demonstration.
 */
import { randomBytes } from "node:crypto";
import {
  type BallotBody,
  fold,
  type ProposalBody,
  type RecordBody,
  type ResolutionBody,
  signRecord,
  verifyBundle,
} from "@cohold/protocol";
import { addressFromPrivateKey, signMessage } from "@orangecheck/bip322";

const ORIGIN = process.argv[2] ?? "http://localhost:4710";
const NAME = process.argv[3] ?? "Smoke Test Co.";

interface Actor {
  name: string;
  priv: string;
  address: string;
  cookie: string;
}

function actor(name: string): Actor {
  const priv = randomBytes(32).toString("hex");
  return { name, priv, address: addressFromPrivateKey(priv, "p2tr"), cookie: "" };
}

async function call(a: Actor | null, method: string, path: string, body?: unknown) {
  const res = await fetch(`${ORIGIN}${path}`, {
    method,
    headers: {
      origin: ORIGIN,
      "sec-fetch-site": "same-origin",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(a?.cookie ? { cookie: a.cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const set = res.headers.getSetCookie?.() ?? [];
  for (const c of set)
    if (a && c.startsWith("__Host-cohold_session=")) a.cookie = c.split(";")[0] as string;
  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    data = { text: text.slice(0, 200) };
  }
  if (!res.ok) throw new Error(`${method} ${path} → ${String(res.status)} ${JSON.stringify(data)}`);
  return data;
}

async function join(a: Actor) {
  const c = await call(a, "POST", "/api/auth/challenge", {});
  await call(a, "POST", "/api/auth/key", {
    challenge: c.id,
    address: a.address,
    signature: signMessage(a.address, String(c.statement), a.priv),
    create: true,
    kind: "device",
    name: a.name,
  });
  console.log(`joined: ${a.name} ${a.address}`);
}

const now = () => new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

async function signAndSend(a: Actor, id: string, body: RecordBody) {
  const env = await signRecord(
    body,
    { address: a.address, signMessage: async (m) => signMessage(a.address, m, a.priv) },
    now(),
  );
  return call(a, "POST", `/api/records/${id}/stamps`, { envelope: env });
}

async function record(a: Actor, body: RecordBody): Promise<string> {
  const r = await call(a, "POST", "/api/records", { body });
  return String(r.id);
}

async function bundle(slug: string) {
  const res = await fetch(`${ORIGIN}/v/${slug}/bundle.json`);
  return res.json();
}

const ada = actor("Ada Founder");
const ben = actor("Ben Founder");
await join(ada);
await join(ben);

// Ada drafts; Ben joins by invitation.
const { id: draftId } = (await call(ada, "POST", "/api/drafts", {})) as { id: string };
const draftPage = await fetch(`${ORIGIN}/drafts/${draftId}`, { headers: { cookie: ada.cookie } });
if (draftPage.status !== 200) throw new Error(`draft page ${String(draftPage.status)}`);
const { defaultCharter } = await import("@cohold/protocol");
// The host's publication witness (D16), which every charter made here names by default.
const witness = (await (await fetch(`${ORIGIN}/api/witness`)).json()) as { address: string | null };
const charter = defaultCharter(witness.address);
const data = {
  name: NAME,
  tagline: "A demonstration venture: two founders, real signatures, a binding vote.",
  entity: null,
  founders: [
    {
      key: "f1",
      name: ada.name,
      role: "CEO",
      email: null,
      person_id: null,
      address: ada.address,
      shares: 6_000_000,
      vesting: { cliff_blocks: 52_560, duration_blocks: 210_240, period_blocks: 4_380 },
    },
    {
      key: "f2",
      name: ben.name,
      role: "CTO",
      email: null,
      person_id: null,
      address: null,
      shares: 4_000_000,
      vesting: { cliff_blocks: 52_560, duration_blocks: 210_240, period_blocks: 4_380 },
    },
  ],
  charter,
};
// The server keeps the owner's own row tied to them: fetch it back to learn Ada's person id.
const saved = (await call(ada, "PUT", `/api/drafts/${draftId}`, { data })) as { data: typeof data };
const inv = (await call(ada, "POST", `/api/drafts/${draftId}/invite`, {
  founder: "f2",
  email: "ben@example.com",
})) as { link: string };
const token = inv.link.split("/invite/")[1] as string;
await call(ben, "POST", "/api/invites/accept", { token, address: ben.address });
console.log(`draft ${draftId}: Ben accepted`);

// Lock it, then each founder signs the formation.
const { record: formationId } = (await call(ada, "POST", `/api/drafts/${draftId}/freeze`, {})) as {
  record: string;
};
// Saving the draft unchanged must leave it locked: unlocking would void signatures already given.
const resaved = (await call(ada, "PUT", `/api/drafts/${draftId}`, { data: saved.data })) as {
  status: string;
};
if (resaved.status !== "signing")
  throw new Error(`an unchanged save unlocked the draft (now ${resaved.status})`);
const fres = await fetch(`${ORIGIN}/r/${formationId}`);
if (fres.status !== 200) throw new Error(`record page ${String(fres.status)}`);
const formationBody = (
  await (async () => {
    // The bytes to sign are the record's; read them from the public record page's source of truth: the API.
    const b = await fetch(`${ORIGIN}/api/records/${formationId}`, {
      headers: { cookie: ada.cookie },
    });
    return (await b.json()) as { body: RecordBody };
  })()
).body;
await signAndSend(ada, formationId, formationBody);
const formed = (await signAndSend(ben, formationId, formationBody)) as {
  published: boolean;
  slug: string | null;
};
if (!formed.published || !formed.slug) throw new Error("formation did not publish");
const slug = formed.slug;
console.log(`formed: ${ORIGIN}/v/${slug}`);

// A vote: a general resolution. Both vote yes; it carries by consent.
const st1 = fold((await verifyBundle(await bundle(slug))).records, {
  at: 10_000_000,
  provisional: true,
});
const tipRes = await fetch("https://mempool.space/api/blocks/tip/height");
const tip = Number(await tipRes.text());
const proposal: ProposalBody = {
  cohold: 1,
  type: "proposal",
  venture: formationId,
  prev: st1.head,
  height: tip,
  decision: "general",
  title: "Adopt the founders' operating plan for 2027",
  text: "Approve the plan as circulated. No automatic effect: this records the owners' decision.",
  action: null,
  closes: tip + 1_008,
};
const pid = await record(ada, proposal);
await signAndSend(ada, pid, proposal);
console.log(`proposal ${pid}`);
for (const a of [ada, ben]) {
  const ballot: BallotBody = {
    cohold: 1,
    type: "ballot",
    venture: formationId,
    proposal: pid,
    voter: a.address,
    choice: "yes",
  };
  const bid = await record(a, ballot);
  await signAndSend(a, bid, ballot);
}
const rep = await verifyBundle(await bundle(slug));
const st2 = fold(rep.records, { at: tip + 1, provisional: true });
const p = st2.proposals.find((x) => x.id === pid);
if (!p) throw new Error("proposal missing from the fold");
const counted = p.ballots.filter((b) => b.counted);
const { count } = await import("@cohold/protocol");
const tally = count(p.rule, p.weights, p.total, p.founders, counted, "consent");
const resolution: ResolutionBody = {
  cohold: 1,
  type: "resolution",
  venture: formationId,
  prev: st2.head,
  height: tip,
  proposal: pid,
  basis: "consent",
  ballots: counted.map((b) => b.id).sort(),
  tally,
};
const rid = await record(ben, resolution);
await signAndSend(ben, rid, resolution);

const final = await verifyBundle(await bundle(slug));
if (final.problems.length) throw new Error(`bundle problems: ${JSON.stringify(final.problems)}`);
const st3 = fold(final.records, { at: tip + 2, provisional: true });
const fp = st3.proposals.find((x) => x.id === pid);
console.log(
  `holders: ${st3.holders.map((h) => `${h.names[0]} ${String(h.outstanding)}`).join(", ")}`,
);
console.log(
  `vote: ${fp?.status} passed=${String(fp?.passed)} yes=${String(fp?.tally.yes)} of ${String(fp?.tally.total)}`,
);
if (!fp?.passed) throw new Error("the vote did not pass");

// Backing, when SMOKE_LIGHTNING names a Lightning address to ask for an invoice (nothing is paid)
// and SMOKE_COSIGN a Cosign project link. The venture is left taking no gifts.
const ln = process.env.SMOKE_LIGHTNING;
if (ln) {
  await call(ada, "PUT", `/api/ventures/${slug}/lightning`, { address: ln });
  const gift = await call(null, "POST", `/api/ventures/${slug}/backings`, {
    amount_sats: 2_100,
    name: "Smoke Patron",
    note: "smoke test",
  });
  if (!String(gift.invoice).startsWith("lnbc21u1")) throw new Error(`not a 2,100 sat invoice`);
  const st = await call(null, "GET", `/api/backings/${String(gift.id)}`);
  if (st.status !== "open") throw new Error(`a fresh gift is ${String(st.status)}, not open`);
  await expectRefusal(call(null, "PUT", `/api/ventures/${slug}/lightning`, { address: ln }), /401/);
  const cosign = process.env.SMOKE_COSIGN;
  if (cosign) {
    await expectRefusal(
      call(ada, "POST", `/api/ventures/${slug}/cosign`, { url: cosign }),
      /mention .*\/v\//,
    );
  }
  await call(ada, "PUT", `/api/ventures/${slug}/lightning`, { address: "" });
  console.log(`backing: invoice for 2,100 sats, open until paid; cosign import asks for the link`);
}
// Founder actions, when SMOKE_ACT=1 (they change the venture, so never on the live demo): Ada posts
// a signed update, adds a second key and moves her shares and seat to it; Ben resigns.
if (process.env.SMOKE_ACT === "1") {
  const tipNow = Number(await (await fetch("https://mempool.space/api/blocks/tip/height")).text());
  const update: RecordBody = {
    cohold: 1,
    type: "update",
    venture: formationId,
    title: "First quarter",
    text: "Shipped the charter builder. Next: the first outside raise.",
    height: tipNow,
  };
  await signAndSend(ada, await record(ada, update), update);

  const ada2 = actor("Ada Founder");
  ada2.cookie = ada.cookie;
  const ch = await call(ada, "POST", "/api/keys/challenge", {});
  await call(ada, "POST", "/api/keys", {
    challenge: ch.id,
    address: ada2.address,
    signature: signMessage(ada2.address, String(ch.statement), ada2.priv),
    kind: "device",
    label: "second key",
  });
  let st = fold((await verifyBundle(await bundle(slug))).records, {
    at: tipNow,
    provisional: true,
  });
  const rekey: RecordBody = {
    cohold: 1,
    type: "rekey",
    venture: formationId,
    prev: st.head,
    height: tipNow,
    from: ada.address,
    to: ada2.address,
  };
  const rkid = await record(ada, rekey);
  await signAndSend(ada, rkid, rekey);
  await signAndSend(ada2, rkid, rekey);
  // The registrar is a majority of the seated founders: with two seated, Ben signs as well.
  await signAndSend(ben, rkid, rekey);

  st = fold((await verifyBundle(await bundle(slug))).records, { at: tipNow, provisional: true });
  const resign: RecordBody = {
    cohold: 1,
    type: "resign",
    venture: formationId,
    prev: st.head,
    height: tipNow,
    address: ben.address,
  };
  await signAndSend(ben, await record(ben, resign), resign);

  const after = await verifyBundle(await bundle(slug));
  if (after.problems.length) throw new Error(`bundle problems: ${JSON.stringify(after.problems)}`);
  st = fold(after.records, { at: tipNow + 1, provisional: true });
  if (st.updates.length !== 1)
    throw new Error(`expected one update, got ${String(st.updates.length)}`);
  const moved = st.holders.find((h) => h.address === ada2.address);
  if (!moved || st.holders.some((h) => h.address === ada.address))
    throw new Error("Ada's shares did not move to her new key");
  const adaSeat = st.seats.find((x) => x.name === "Ada Founder");
  if (adaSeat?.address !== ada2.address || adaSeat.status !== "seated")
    throw new Error("Ada's seat did not move to her new key");
  if (st.seats.find((x) => x.address === ben.address)?.status !== "resigned")
    throw new Error("Ben's seat is not resigned");
  for (const path of [`/v/${slug}`, `/v/${slug}/act`]) {
    const res = await fetch(`${ORIGIN}${path}`, { headers: { cookie: ada.cookie } });
    if (res.status !== 200) throw new Error(`${path} answered ${String(res.status)}`);
  }
  console.log(
    `act: update posted; ${String(moved.outstanding)} shares and the seat moved to a new key; Ben resigned`,
  );
}

// The witness lists every published signature in a checkpoint the cron signs, and signs no second
// checkpoint while nothing new arrives. Needs this host's CRON_SECRET (local runs).
if (witness.address && process.env.CRON_SECRET) {
  const cron = async () => {
    const res = await fetch(`${ORIGIN}/api/cron/anchors`, {
      headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
    });
    if (res.status !== 200) throw new Error(`cron answered ${String(res.status)}`);
    return ((await res.json()) as { checkpoints: { signed: number } }).checkpoints.signed;
  };
  const first = await cron();
  if (first < 1) throw new Error("the cron signed no checkpoint for the new venture");
  const again = await cron();
  if (again !== 0) throw new Error(`a second cron run signed ${String(again)} more checkpoint(s)`);
  const rep = await verifyBundle(await bundle(slug));
  if (rep.problems.length) throw new Error(`bundle problems: ${JSON.stringify(rep.problems)}`);
  const cps = rep.records.filter((r) => r.body.type === "checkpoint");
  const listed = new Set(cps.flatMap((r) => (r.body as { seen: string[] }).seen));
  const sigs = rep.records
    .filter((r) => r.body.type !== "checkpoint")
    .flatMap((r) => [...r.signatures.keys()].map((a) => `${r.id}:${a}`));
  const unlisted = sigs.filter((k) => !listed.has(k));
  if (unlisted.length) throw new Error(`the witness did not list ${unlisted.join(", ")}`);
  const ws = fold(rep.records, {
    at: Number(await (await fetch("https://mempool.space/api/blocks/tip/height")).text()) + 1,
    provisional: true,
  }).witness;
  if (ws?.address !== witness.address || ws.checkpoints < 1)
    throw new Error(`the fold does not count the witness: ${JSON.stringify(ws)}`);
  console.log(
    `witness: ${String(cps.length)} checkpoint(s) list all ${String(sigs.length)} signatures; a second run signed none`,
  );
}
// Deleting an account forgets the person, never the register. Ben starts a proposal and leaves it
// unsigned, then deletes his account: the proposal is withdrawn, his old cookie is worthless, and the
// bundle verifies with every signature it had. His same key then joins again as a new account that
// signs for the venture. That account is deleted too, so the run leaves nobody behind.
{
  const tipNow = Number(await (await fetch("https://mempool.space/api/blocks/tip/height")).text());
  const before = await verifyBundle(await bundle(slug));
  const sigs = (r: typeof before) => r.records.reduce((n, x) => n + x.signatures.size, 0);
  const unsigned: ProposalBody = {
    cohold: 1,
    type: "proposal",
    venture: formationId,
    prev: fold(before.records, { at: tipNow, provisional: true }).head,
    height: tipNow,
    decision: "general",
    title: "Left unsigned",
    text: "Withdrawn when the account that started it is deleted.",
    action: null,
    closes: tipNow + 1_008,
  };
  const unsignedId = await record(ben, unsigned);
  await call(null, "GET", `/api/records/${unsignedId}`);
  await expectRefusal(call(ben, "DELETE", "/api/me", {}), /400 .*unconfirmed/);
  const oldCookie = ben.cookie;
  const gone = await call(ben, "DELETE", "/api/me", { confirm: "delete" });
  await expectRefusal(call({ ...ben, cookie: oldCookie }, "POST", "/api/me", { name: "x" }), /401/);
  await expectRefusal(call(null, "GET", `/api/records/${unsignedId}`), /404/);
  const after = await verifyBundle(await bundle(slug));
  if (after.problems.length || sigs(after) !== sigs(before))
    throw new Error(`deleting an account changed the register: ${JSON.stringify(after.problems)}`);
  await join(ben);
  const key = await (await fetch(`${ORIGIN}/key`, { headers: { cookie: ben.cookie } })).text();
  if (!key.includes(`href="/v/${slug}"`) || !key.includes("You sign for"))
    throw new Error("Ben's key, joined again, doesn't sign for the venture");
  await call(ben, "DELETE", "/api/me", { confirm: "delete" });
  console.log(
    `delete: Ben's account deleted (orangecheck identity: ${String(gone.identity)}); his unsigned proposal withdrawn; all ${String(sigs(after))} signatures still verify; his key joined again and signs for ${NAME}`,
  );
}
console.log(`OK ${ORIGIN}/v/${slug}`);

async function expectRefusal(p: Promise<unknown>, why: RegExp) {
  try {
    await p;
  } catch (e) {
    if (why.test(String(e))) return;
    throw e;
  }
  throw new Error(`expected a refusal matching ${String(why)}`);
}
void saved;
