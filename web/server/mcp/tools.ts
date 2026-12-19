/**
 * Cohold's MCP tools: what a connected app (Claude, ChatGPT, any MCP client) may do for the person
 * who connected it. Each tool reuses the module the site's own pages and routes use, so the rules
 * are the same and live in one place.
 *
 * An app can never sign. Signatures come only from the person's key, made from their passkey in
 * their own browser. For anything that needs one, a tool prepares the record exactly as the site's
 * pages do (createRecord, or freezing a draft) and answers the link where the person reviews and
 * signs it: /r/<id>.
 *
 * Which tools a connection sees follows its scopes: `read` for reading, `prepare` for drafting and
 * preparing, `owner` for the owner tools, and those only while the person is still the owner.
 */
import "server-only";
import {
  type Action,
  canSign,
  checkedHeaderSource,
  DECISIONS,
  type DecisionKey,
  fold,
  lint,
  missing,
  needsFor,
  otsAnchorCheck,
  parseCharter,
  type RecordBody,
  stateRootOf,
  type VentureState,
  verifyBundle,
} from "@cohold/protocol";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  type DraftData,
  type DraftFounder,
  draftProblems,
  STANDARD_VESTING,
  TAGLINE_MAX,
} from "@/lib/draft";
import { DECISIONS_FOR, KIND_WORDS, type Kind } from "@/lib/proposals";
import { carryOutFor, resultNow } from "@/lib/resolve";
import { audit } from "../audit";
import { room, take } from "../auth/limits";
import { parseEmail } from "../auth/people";
import type { Person } from "../auth/viewer";
import { pg } from "../db";
import {
  createDraft,
  type Draft,
  freezeDraft,
  getDraft,
  inviteFounder,
  inviteRules,
  myDrafts,
  saveDraft,
} from "../drafts";
import { ownerDeps } from "../owner-console";
import {
  ballotProblem,
  bundleOf,
  collectingRecords,
  createRecord,
  getRecord,
  RecordError,
  trialBallot,
  type VentureView,
  ventureView,
} from "../register/store";
import {
  findVenture,
  listedVentures,
  searchVentures,
  type VentureRow,
  venturesOf,
  waitingOn,
} from "../ventures";
import { isOwner } from "./owner";
import { visibleCollecting } from "./rules";
import type { Connection } from "./store";
import {
  charterWords,
  clockWords,
  findingsWords,
  nameOf,
  recordLine,
  ventureState,
  voteDetail,
} from "./views";

export interface Ctx {
  conn: Connection;
  person: Person;
  origin: string;
}

type Result = CallToolResult;

const ok = (value: unknown): Result => ({
  content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
});
const no = (message: string): Result => ({
  content: [{ type: "text", text: message }],
  isError: true,
});

/** Runs a tool body; a refusal from Cohold's rules becomes the tool's error, in its own words. */
function guarded<A>(fn: (args: A) => Promise<Result>): (args: A) => Promise<Result> {
  return async (args) => {
    try {
      return await fn(args);
    } catch (e) {
      if (e instanceof RecordError) return no(e.message);
      console.error("mcp tool failed", e);
      return no("Something went wrong on Cohold's side. Try again in a minute.");
    }
  };
}

const READ = { readOnlyHint: true, openWorldHint: false } as const;
const PREPARE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false } as const;

const ventureArg = z
  .string()
  .min(1)
  .max(200)
  .describe("The venture: its slug (as in cohold.space/v/<slug>), its id, or its page URL.");
const recordIdArg = z
  .string()
  .regex(/^[0-9a-f]{64}$/)
  .describe("A record id: 64 lowercase hex characters.");
const draftArg = z
  .string()
  .min(1)
  .max(40)
  .describe("The draft's id, as my_drafts lists it (d_...).");

const slugOf = (ref: string) => /\/v\/([a-z0-9-]+)/i.exec(ref)?.[1] ?? ref.trim();

async function loadVenture(ref: string): Promise<{ v: VentureRow; view: VentureView }> {
  const v = await findVenture(slugOf(ref));
  const view = v ? await ventureView(v.id) : undefined;
  if (!v || !view)
    throw new RecordError(404, `There's no venture "${ref}". Find one with search_ventures.`);
  return { v, view };
}

/** The person's own part in a venture: shares and seats held by their keys. */
function yourPart(s: VentureState, p: Person) {
  const mine = new Set(p.addresses);
  return {
    holdings: s.holders
      .filter((h) => mine.has(h.address))
      .map((h) => ({
        address: h.address,
        shares: h.outstanding,
        vested: h.vested,
        votes: h.votes,
      })),
    seats: s.seats
      .filter((x) => mine.has(x.address))
      .map((x) => ({
        address: x.address,
        name: x.name,
        status: x.status,
        term_ends_at_block: x.term_end,
      })),
  };
}

function draftView(d: Draft, c: Ctx) {
  const problems = draftProblems(d.data);
  return {
    id: d.id,
    url: `${c.origin}/drafts/${d.id}`,
    status: d.status,
    yours: d.owner_id === c.person.personId,
    name: d.data.name,
    tagline: d.data.tagline,
    entity: d.data.entity,
    founders: d.data.founders.map((f) => ({
      key: f.key,
      name: f.name,
      role: f.role,
      email: f.email,
      joined: f.person_id !== null,
      has_key: f.address !== null,
      shares: f.shares,
      vesting: f.vesting,
    })),
    ready_to_sign: problems.length === 0,
    problems,
    findings: findingsWords(lint(d.data.charter)),
    charter: d.data.charter,
    signing_url: d.status === "signing" && d.record_id ? `${c.origin}/r/${d.record_id}` : null,
    updated_at: d.updated_at,
  };
}

/** The answer for a record the person must now go and sign. */
function prepared(c: Ctx, what: string, id: string, body: RecordBody, s: VentureState | null) {
  const needs = needsFor(s, body);
  const name = (a: string) => (s ? nameOf(s, a) : a);
  return {
    prepared: what,
    record: id,
    says: recordLine(body, s),
    sign_here: `${c.origin}/r/${id}`,
    who_must_sign: [
      ...needs.all.map((a) => name(a)),
      ...needs.groups.map((g) => (g.of === "anyone" ? "anyone" : `${String(g.k)} of ${g.label}`)),
    ],
    next: "Nothing is signed yet. Open sign_here, read the record, and sign it with your key in your browser. Neither Cohold nor this app can sign for you.",
  };
}

async function auditAct(c: Ctx, tool: string, detail: Record<string, unknown>) {
  await audit({
    actor: c.person.personId,
    action: `mcp.${tool}`,
    detail: { client: c.conn.clientId, grant: c.conn.grantId, ...detail },
  });
}

/** Deep-merges a change into a charter: objects merge, anything else (arrays too) replaces. */
function merged(base: unknown, change: unknown): unknown {
  if (!change || typeof change !== "object" || Array.isArray(change)) return change;
  if (!base || typeof base !== "object" || Array.isArray(base)) return change;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(change as Record<string, unknown>))
    out[k] = merged(out[k], v);
  return out;
}

function charterWith(base: DraftData["charter"], change: Record<string, unknown>, version: number) {
  try {
    return parseCharter({ ...(merged(base, change) as object), version });
  } catch (e) {
    throw new RecordError(400, `That charter isn't valid: ${e instanceof Error ? e.message : e}`);
  }
}

const vestingArg = z
  .union([
    z.enum(["standard", "none"]),
    z.object({
      cliff_blocks: z.number().int().min(0),
      duration_blocks: z.number().int().min(1),
      period_blocks: z.number().int().min(1),
    }),
  ])
  .describe(
    '"standard" (4 years, a 1-year cliff, monthly), "none" (vested at once), or blocks: 52,560 is about a year.',
  );

const vestingOf = (v: z.infer<typeof vestingArg>): DraftFounder["vesting"] =>
  v === "standard" ? { ...STANDARD_VESTING } : v === "none" ? null : v;

export function coholdServer(c: Ctx): McpServer {
  const server = new McpServer(
    {
      name: "cohold",
      title: "Cohold",
      version: "1.1.0",
      websiteUrl: c.origin,
      icons: [{ src: `${c.origin}/icon.svg`, mimeType: "image/svg+xml", sizes: ["any"] }],
    },
    {
      instructions:
        "Cohold keeps ventures' cap tables, founder seats, charters and votes as signed records anyone can verify. These tools read them, draft charters, and prepare records. They never sign: anything that needs a signature comes back as a cohold.space link where the person reviews it and signs with their own key. Heights are Bitcoin block heights (144 a day, about 52,560 a year).",
    },
  );
  const p = c.person;
  const can = (s: string) => c.conn.scope.includes(s as never);

  /** A venture as get_venture and fetch give it: its state now and the reader's part in it. */
  async function ventureDoc(ref: string) {
    const { v, view } = await loadVenture(ref);
    return {
      v,
      doc: {
        ...ventureState(view.now, view.tip, view.root, { origin: c.origin, slug: v.slug }),
        tagline: v.tagline,
        confirmed_by_bitcoin: {
          note: "Counting only signatures Bitcoin has anchored so far.",
          shares: view.confirmed.totals.outstanding,
          state_root: stateRootOf(view.confirmed),
        },
        you: yourPart(view.now, p),
      },
    };
  }

  /** A record as get_record and fetch give it, or null when there's none. */
  async function recordDoc(id: string) {
    const r = await getRecord(id);
    if (!r) return null;
    const view = r.body.type === "formation" ? undefined : await ventureView(r.venture);
    const s = view?.now ?? null;
    const v = await findVenture(r.venture);
    const signed = new Set(r.stamps.map((x) => x.address));
    let still: unknown = null;
    let yours: string[] = [];
    try {
      const needs = needsFor(s, r.body);
      const left = missing(needs, signed);
      still = {
        keys: left.addresses,
        groups: left.groups.map((g) => ({ label: g.label, k: g.k })),
      };
      if (!r.published_at) yours = p.addresses.filter((a) => canSign(needs, signed, a));
    } catch {
      still = "can't be worked out against the register as it stands";
    }
    return {
      id: r.id,
      type: r.type,
      venture: v ? { name: v.name, slug: v.slug, url: `${c.origin}/v/${v.slug}` } : r.venture,
      says: recordLine(r.body, s),
      published: r.published_at !== null,
      body: r.body,
      bytes: r.text,
      signatures: r.stamps.map((x) => ({ address: x.address, anchored_at_block: x.anchor })),
      still_to_sign: r.published_at ? [] : still,
      your_keys_that_can_sign: yours,
      url: `${c.origin}/r/${r.id}`,
    };
  }

  /** One of the reader's drafts as get_draft and fetch give it, or null when it isn't theirs. */
  async function draftDoc(id: string) {
    const d = await getDraft(id, p);
    return d ? { ...draftView(d, c), charter_in_words: charterWords(d.data.charter) } : null;
  }

  // -------------------------------------------------------------------------------------------
  // Reading
  // -------------------------------------------------------------------------------------------
  if (can("read")) {
    server.registerTool(
      "search_ventures",
      {
        title: "Search ventures",
        description:
          "List or search the public directory of ventures on Cohold, newest first. Leave query empty to list them all.",
        inputSchema: {
          query: z.string().max(100).optional().describe("Words in the name, slug or tagline."),
          limit: z.number().int().min(1).max(50).optional(),
        },
        annotations: READ,
      },
      guarded(async ({ query, limit }) => {
        const rows = query?.trim()
          ? await searchVentures(query.trim(), limit ?? 20)
          : await listedVentures(limit ?? 20);
        return ok(
          rows.map((v) => ({
            name: v.name,
            slug: v.slug,
            tagline: v.tagline,
            url: `${c.origin}/v/${v.slug}`,
            formed: v.formed_at,
          })),
        );
      }),
    );

    server.registerTool(
      "get_venture",
      {
        title: "Get a venture",
        description:
          "A venture's state now, folded from its signed records: owners with shares, votes and vesting; founders' seats and terms; open and past votes with their rules and counts; the charter's decision rules in plain words; the witness; and your own part in it.",
        inputSchema: { venture: ventureArg },
        annotations: READ,
      },
      guarded(async ({ venture }) => ok((await ventureDoc(venture)).doc)),
    );

    server.registerTool(
      "list_records",
      {
        title: "List a venture's records",
        description:
          "A venture's signed records, newest first: each with what it says, whether the register applied it, and its signatures. Records still collecting signatures come first, but only those you made or that wait on your keys: the rest aren't public until they're complete.",
        inputSchema: {
          venture: ventureArg,
          type: z
            .enum([
              "formation",
              "issue",
              "proposal",
              "resolution",
              "ballot",
              "update",
              "rekey",
              "resign",
              "milestone",
              "checkpoint",
            ])
            .optional(),
          limit: z.number().int().min(1).max(200).optional(),
        },
        annotations: READ,
      },
      guarded(async ({ venture, type, limit }) => {
        const { v, view } = await loadVenture(venture);
        const s = view.now;
        const want = (t: string) => !type || t === type;
        // Records still collecting signatures aren't public: only this person's own, as on the site.
        const collecting = visibleCollecting(
          (await collectingRecords(v.id)).filter((r) => want(r.type)),
          p.personId,
          p.addresses,
        );
        const published = view.records.filter((r) => want(r.type)).reverse();
        return ok({
          venture: v.slug,
          collecting_signatures: collecting.map((r) => {
            let waiting: unknown = null;
            try {
              const left = missing(needsFor(s, r.body), new Set(r.stamps.map((x) => x.address)));
              waiting = [
                ...left.addresses.map((a) => nameOf(s, a)),
                ...left.groups.map((g) =>
                  g.of === "anyone" ? "anyone" : `${String(g.k)} of ${g.label}`,
                ),
              ];
            } catch {
              waiting = "can't be worked out against the register as it stands";
            }
            return {
              id: r.id,
              type: r.type,
              says: recordLine(r.body, s),
              waiting_for: waiting,
              url: `${c.origin}/r/${r.id}`,
            };
          }),
          published: published.slice(0, limit ?? 50).map((r) => {
            const e = s.entries.find((x) => x.id === r.id);
            return {
              id: r.id,
              type: r.type,
              says: recordLine(r.body, s),
              status: e?.status ?? "detached",
              effective_at_block: e?.effective ?? null,
              reason: e?.reason ?? null,
              signatures: r.stamps.length,
              anchored: r.stamps.filter((x) => x.anchor !== null).length,
              url: `${c.origin}/r/${r.id}`,
            };
          }),
          published_not_shown: Math.max(0, published.length - (limit ?? 50)),
        });
      }),
    );

    server.registerTool(
      "get_record",
      {
        title: "Get a record",
        description:
          "One record by id: its exact body, whether it is published, each signature and its Bitcoin anchor, who still has to sign, and which of your keys could.",
        inputSchema: { id: recordIdArg },
        annotations: READ,
      },
      guarded(async ({ id }) => {
        const doc = await recordDoc(id);
        return doc ? ok(doc) : no("There's no such record, or it was withdrawn.");
      }),
    );

    server.registerTool(
      "get_vote",
      {
        title: "Get a vote",
        description:
          "One vote (a proposal) in full: its text and action, the rule that decides it and what passing takes now, every ballot, which of your keys can vote and with what weight, and whether its result can be recorded yet.",
        inputSchema: { venture: ventureArg, proposal: recordIdArg },
        annotations: READ,
      },
      guarded(async ({ venture, proposal }) => {
        const { v, view } = await loadVenture(venture);
        const s = view.now;
        const pr = s.proposals.find((x) => x.id === proposal);
        if (!pr) return no("That isn't a vote in this venture. get_venture lists its votes.");
        const res = resultNow(s, view.confirmed, pr.id, view.tip);
        return ok({
          ...voteDetail(s, pr, view.tip, `${c.origin}/v/${v.slug}/p/${pr.id}`),
          you_can_vote_as:
            pr.status === "open"
              ? p.addresses.flatMap((a) =>
                  ballotProblem(view, v.id, pr.id, a)
                    ? []
                    : [{ address: a, weight: trialBallot(view, v.id, pr.id, a)?.weight ?? 0 }],
                )
              : [],
          result:
            res === null
              ? "Not yet: Bitcoin hasn't confirmed the proposal."
              : res.ok
                ? "Anyone can record it now: prepare_result."
                : res.why,
          shares_to_issue: carryOutFor(s, pr, view.tip)
            ? "The vote passed: the registrar can record the issue now (prepare_issue)."
            : null,
        });
      }),
    );

    server.registerTool(
      "venture_clock",
      {
        title: "What's on the clock",
        description:
          "What falls due next in a venture, soonest first: vesting cliffs and steps, founder terms and renewal windows, votes closing, the founders' next update.",
        inputSchema: { venture: ventureArg, limit: z.number().int().min(1).max(50).optional() },
        annotations: READ,
      },
      guarded(async ({ venture, limit }) => {
        const { v, view } = await loadVenture(venture);
        return ok({
          venture: v.slug,
          now_at_block: view.tip,
          due: clockWords(view.now, view.tip, limit ?? 12),
        });
      }),
    );

    server.registerTool(
      "verify_venture",
      {
        title: "Verify a venture",
        description:
          "Checks a venture the way the independent verifier does: every signature (BIP-322) and every OpenTimestamps proof against Bitcoin block headers from two explorers, then folds the records and compares the state root with the one Cohold shows. Takes a few seconds to a minute.",
        inputSchema: { venture: ventureArg },
        annotations: { ...READ, openWorldHint: true },
      },
      guarded(async ({ venture }) => {
        // Each check reads every anchor's block from two public explorers: a few an hour.
        const taken = await take([
          { name: "mcp-verify-h", who: p.personId, limit: 20, windowSec: 3600 },
        ]);
        if (!taken.ok)
          return no(
            `You've checked ventures a lot this hour. Try again in ${String(Math.ceil(taken.retryAfterSec / 60))} minutes.`,
          );
        const { v, view } = await loadVenture(venture);
        const bundle = await bundleOf(v.id);
        if (!bundle) return no("That venture has no bundle to check.");
        const rep = await verifyBundle(bundle, otsAnchorCheck(checkedHeaderSource()));
        const sigs = Object.values(rep.signatures).flat();
        const now = fold(rep.records, { at: view.tip, provisional: true });
        const confirmed = fold(rep.records, { at: view.tip, provisional: false });
        const root = stateRootOf(now);
        // What the independent verifier fails on, this fails on too.
        const withheld = Math.max(
          now.witness?.unpublished ?? 0,
          confirmed.witness?.unpublished ?? 0,
        );
        return ok({
          venture: v.slug,
          at_block: view.tip,
          records: rep.records.length,
          signatures: sigs.length,
          anchored: sigs.filter((x) => x.anchor !== null).length,
          problems: rep.problems,
          anchors_not_confirmed: rep.anchorFailures,
          signatures_the_witness_lists_but_the_records_leave_out: withheld,
          state_root_folded_here: root,
          state_root_cohold_shows: view.root,
          match:
            root === view.root &&
            rep.problems.length === 0 &&
            rep.anchorFailures.length === 0 &&
            withheld === 0,
          confirmed_state_root: stateRootOf(confirmed),
          trust:
            "This ran on Cohold's own server. To trust nobody, run the open-source verifier yourself: node verify/cli.ts " +
            `${c.origin}/v/${v.slug} (https://github.com/Xaxis/cohold).`,
        });
      }),
    );

    server.registerTool(
      "whoami",
      {
        title: "Who am I",
        description:
          "Your Cohold account: name, email, orangecheck identity, signing keys, and what this connection may do.",
        annotations: READ,
      },
      guarded(async () =>
        ok({
          name: p.name || null,
          email: p.email,
          orangecheck: p.didOc,
          signing_keys: p.addresses,
          has_signing_key: p.addresses.length > 0,
          make_a_key: p.addresses.length ? null : `${c.origin}/key`,
          connection: { app: c.conn.clientName, may: c.conn.scope },
          owner: c.conn.scope.includes("owner") && isOwner(p),
        }),
      ),
    );

    server.registerTool(
      "my_ventures",
      {
        title: "My ventures",
        description:
          "The ventures your keys hold shares or founder seats in, with your part in each.",
        annotations: READ,
      },
      guarded(async () => {
        const rows = (await venturesOf(p.addresses)).slice(0, 20);
        const out = [];
        for (const v of rows) {
          const view = await ventureView(v.id);
          out.push({
            name: v.name,
            slug: v.slug,
            url: `${c.origin}/v/${v.slug}`,
            ...(view ? yourPart(view.now, p) : {}),
            open_votes: view?.now.proposals.filter((x) => x.status === "open").length ?? 0,
          });
        }
        return ok(out);
      }),
    );

    server.registerTool(
      "my_drafts",
      {
        title: "My drafts",
        description:
          "Charters you are drafting or co-founding, still being edited or being signed.",
        annotations: READ,
      },
      guarded(async () =>
        ok(
          (await myDrafts(p)).map((d) => ({
            id: d.id,
            name: d.data.name || "Untitled venture",
            status: d.status,
            yours: d.owner_id === p.personId,
            founders: d.data.founders.length,
            url: `${c.origin}/drafts/${d.id}`,
            signing_url:
              d.status === "signing" && d.record_id ? `${c.origin}/r/${d.record_id}` : null,
            updated_at: d.updated_at,
          })),
        ),
      ),
    );

    server.registerTool(
      "get_draft",
      {
        title: "Get a draft",
        description:
          "One draft charter: its founders and their shares and vesting, the full charter, what still stops it from being signed, and the charter's findings (dangerous, contradictory or unusual rules).",
        inputSchema: { draft: draftArg },
        annotations: READ,
      },
      guarded(async ({ draft }) => {
        const doc = await draftDoc(draft);
        return doc ? ok(doc) : no("There's no such draft of yours. my_drafts lists them.");
      }),
    );

    server.registerTool(
      "my_pending_signatures",
      {
        title: "Waiting for my signature",
        description:
          "Records waiting for one of your keys to sign them, newest first, each with its signing link.",
        annotations: READ,
      },
      guarded(async () =>
        ok(
          (await waitingOn(p.addresses)).map((w) => ({
            id: w.id,
            type: w.type,
            venture: w.name,
            since: w.created_at,
            sign_here: `${c.origin}/r/${w.id}`,
          })),
        ),
      ),
    );

    // ChatGPT's deep research and company knowledge call only these two, by these names and in
    // these shapes (developers.openai.com/docs/mcp). Everything in them, the tools above give too.
    const hits = (results: { id: string; title: string; url: string }[]): Result => ({
      structuredContent: { results },
      content: [{ type: "text", text: JSON.stringify({ results }) }],
    });
    server.registerTool(
      "search",
      {
        title: "Search Cohold",
        description:
          "Search Cohold: public ventures by name, slug or tagline, your own ventures and drafts, and a record by its 64-character id. Each result has an id to pass to fetch.",
        inputSchema: {
          query: z
            .string()
            .max(200)
            .describe(
              "Words to look for, a venture's page URL, or a record id. Empty lists the newest ventures.",
            ),
        },
        outputSchema: {
          results: z.array(z.object({ id: z.string(), title: z.string(), url: z.string() })),
        },
        annotations: READ,
      },
      guarded(async ({ query }) => {
        const q = query.trim();
        const words = slugOf(q).toLowerCase();
        const has = (...xs: string[]) => !words || xs.some((x) => x.toLowerCase().includes(words));
        const out = new Map<string, { id: string; title: string; url: string }>();
        const add = (id: string, title: string, url: string) => {
          if (!out.has(id)) out.set(id, { id, title, url });
        };
        if (/^[0-9a-f]{64}$/.test(q)) {
          const r = await recordDoc(q);
          if (r) add(`record:${r.id}`, r.says, r.url);
        }
        for (const v of await venturesOf(p.addresses))
          if (has(v.name, v.slug, v.tagline))
            add(`venture:${v.slug}`, v.name, `${c.origin}/v/${v.slug}`);
        for (const d of await myDrafts(p))
          if (has(d.data.name, d.data.tagline))
            add(
              `draft:${d.id}`,
              `Draft: ${d.data.name || "Untitled venture"}`,
              `${c.origin}/drafts/${d.id}`,
            );
        for (const v of words ? await searchVentures(words, 20) : await listedVentures(20))
          add(`venture:${v.slug}`, v.name, `${c.origin}/v/${v.slug}`);
        return hits([...out.values()].slice(0, 25));
      }),
    );

    server.registerTool(
      "fetch",
      {
        title: "Fetch from Cohold",
        description:
          "Everything about one result of search, by its id: a venture (venture:<slug>) with its owners, seats, votes, charter in words and your part in it; a record (record:<id>) with its exact body and signatures; or one of your drafts (draft:<id>). A cohold.space page URL works as an id too.",
        inputSchema: {
          id: z.string().min(1).max(300).describe("An id from search, or a page URL."),
        },
        outputSchema: {
          id: z.string(),
          title: z.string(),
          text: z.string(),
          url: z.string(),
          metadata: z.record(z.string(), z.unknown()).nullable(),
        },
        annotations: READ,
      },
      guarded(async ({ id }) => {
        const ref =
          /^(venture|record|draft):(.+)$/.exec(id.trim()) ??
          /\/(r)\/([0-9a-f]{64})/.exec(id) ??
          /\/(drafts)\/([A-Za-z0-9_]+)/.exec(id) ??
          /\/(v)\/([a-z0-9-]+)/i.exec(id);
        const kind = { r: "record", drafts: "draft", v: "venture" }[ref?.[1] ?? ""] ?? ref?.[1];
        const key = ref?.[2] ?? "";
        const doc = (title: string, url: string, body: unknown, metadata: object) => {
          const d = { id, title, text: JSON.stringify(body, null, 2), url, metadata };
          return {
            structuredContent: d,
            content: [{ type: "text" as const, text: JSON.stringify(d) }],
          };
        };
        if (kind === "venture") {
          const { v, doc: d } = await ventureDoc(key);
          return doc(v.name, `${c.origin}/v/${v.slug}`, d, {
            kind,
            slug: v.slug,
            tagline: v.tagline,
          });
        }
        if (kind === "record" && /^[0-9a-f]{64}$/.test(key)) {
          const d = await recordDoc(key);
          if (d) return doc(d.says, d.url, d, { kind, type: d.type, published: d.published });
        }
        if (kind === "draft") {
          const d = await draftDoc(key);
          if (d)
            return doc(`Draft: ${d.name || "Untitled venture"}`, d.url, d, {
              kind,
              status: d.status,
            });
        }
        return no("Nothing has that id, or it isn't yours to read. Use an id from search.");
      }),
    );
  }

  // -------------------------------------------------------------------------------------------
  // Drafting and preparing: never signing
  // -------------------------------------------------------------------------------------------
  if (can("prepare")) {
    const founderPatch = z.object({
      key: z
        .string()
        .max(40)
        .optional()
        .describe("An existing founder's key, to change them. Leave out to add a founder."),
      name: z.string().max(100).optional(),
      role: z.string().max(100).optional(),
      shares: z.number().int().min(0).optional(),
      vesting: vestingArg.optional(),
    });

    async function ownDraft(id: string): Promise<Draft> {
      const d = await getDraft(id, p);
      if (!d) throw new RecordError(404, "There's no such draft of yours. my_drafts lists them.");
      if (d.owner_id !== p.personId)
        throw new RecordError(403, "Only whoever started this draft can change it.");
      return d;
    }

    server.registerTool(
      "create_draft",
      {
        title: "Start a venture",
        description:
          "Starts a new draft charter with Cohold's defaults, with you as its first founder. Edit it with edit_draft, invite co-founders, then prepare it for signing.",
        inputSchema: {
          name: z.string().max(100).optional(),
          tagline: z.string().max(TAGLINE_MAX).optional(),
        },
        annotations: PREPARE,
      },
      guarded(async ({ name, tagline }) => {
        const id = await createDraft(p);
        let d = await ownDraft(id);
        if (name !== undefined || tagline !== undefined)
          d = await saveDraft(id, p, {
            ...d.data,
            name: name ?? d.data.name,
            tagline: tagline ?? d.data.tagline,
          });
        await auditAct(c, "create_draft", { draft: id });
        return ok(draftView(d, c));
      }),
    );

    server.registerTool(
      "edit_draft",
      {
        title: "Edit a draft",
        description:
          "Changes a draft you started: its name, tagline, legal entity, founders (shares, vesting, roles) and charter. `charter` is merged into the current charter (objects merge, lists replace); get_draft shows its fields. Editing a draft that founders are signing withdraws that record, and everyone signs again.",
        inputSchema: {
          draft: draftArg,
          name: z.string().max(100).optional(),
          tagline: z.string().max(TAGLINE_MAX).optional(),
          entity: z
            .object({
              legal_name: z.string().max(200),
              jurisdiction: z.string().max(10).describe("ISO 3166-2 style: US-DE, US-WY, KY, GB."),
              form: z.enum([
                "c_corp",
                "llc",
                "duna",
                "dao_llc",
                "foundation",
                "cooperative",
                "other",
              ]),
              registration: z.string().max(100),
            })
            .nullable()
            .optional()
            .describe("The legal entity, or null for none yet."),
          founders: z.array(founderPatch).max(20).optional(),
          remove_founders: z
            .array(z.string().max(40))
            .max(20)
            .optional()
            .describe("Keys of founders to remove."),
          charter: z
            .record(z.string(), z.unknown())
            .optional()
            .describe("Charter fields to change."),
        },
        annotations: PREPARE,
      },
      guarded(async (a) => {
        const d = await ownDraft(a.draft);
        const data: DraftData = structuredClone(d.data);
        if (a.name !== undefined) data.name = a.name;
        if (a.tagline !== undefined) data.tagline = a.tagline;
        if (a.entity !== undefined)
          data.entity = a.entity ? { ...a.entity, documents: data.entity?.documents ?? [] } : null;
        if (a.remove_founders?.length) {
          const gone = new Set(a.remove_founders);
          data.founders = data.founders.filter((f) => !gone.has(f.key));
        }
        let n = 0;
        for (const f of a.founders ?? []) {
          const row = f.key ? data.founders.find((x) => x.key === f.key) : undefined;
          if (f.key && !row)
            return no(`There's no founder with key ${f.key}. get_draft lists them.`);
          const target: DraftFounder = row ?? {
            key: `f${String(Date.now())}${String(n++)}`,
            name: "",
            role: "Founder",
            email: null,
            person_id: null,
            address: null,
            shares: 4_000_000,
            vesting: { ...STANDARD_VESTING },
          };
          if (f.name !== undefined) target.name = f.name;
          if (f.role !== undefined) target.role = f.role;
          if (f.shares !== undefined) target.shares = f.shares;
          if (f.vesting !== undefined) target.vesting = vestingOf(f.vesting);
          if (!row) data.founders.push(target);
        }
        if (a.charter) data.charter = charterWith(data.charter, a.charter, data.charter.version);
        const wasSigning = d.status === "signing";
        const saved = await saveDraft(d.id, p, data);
        await auditAct(c, "edit_draft", { draft: d.id });
        return ok({
          ...draftView(saved, c),
          note:
            wasSigning && saved.status === "editing"
              ? "Founders were signing this charter. The edit withdrew that record: prepare it for signing again when it's ready."
              : undefined,
        });
      }),
    );

    server.registerTool(
      "invite_cofounder",
      {
        title: "Invite a co-founder",
        description:
          "Invites someone by email to co-found a draft you started: Cohold mails them a link where they review the charter and join with their own key. Name an existing founder's key, or give a name (and shares) to add a new founder first.",
        inputSchema: {
          draft: draftArg,
          email: z.string().max(320),
          founder: z
            .string()
            .max(40)
            .optional()
            .describe("The founder's key in the draft, if they are already listed."),
          name: z.string().max(100).optional(),
          role: z.string().max(100).optional(),
          shares: z.number().int().min(0).optional(),
        },
        annotations: { ...PREPARE, openWorldHint: true },
      },
      guarded(async (a) => {
        const email = parseEmail(a.email);
        if (!email) return no("That doesn't look like an email address.");
        // Counted by inviteFounder; asked first here so a refusal doesn't leave a new founder row.
        const free = await room(inviteRules(p));
        if (!free.ok) return no("That's a lot of invitations for now. Try again later.");
        let d = await ownDraft(a.draft);
        let key = a.founder;
        if (!key) {
          key = `f${String(Date.now())}`;
          d = await saveDraft(d.id, p, {
            ...d.data,
            founders: [
              ...d.data.founders,
              {
                key,
                name: a.name ?? "",
                role: a.role ?? "Founder",
                email: null,
                person_id: null,
                address: null,
                shares: a.shares ?? 4_000_000,
                vesting: { ...STANDARD_VESTING },
              },
            ],
          });
        }
        const r = await inviteFounder(d.id, p, key, email);
        await auditAct(c, "invite_cofounder", { draft: d.id, founder: key });
        return ok({
          invited: email,
          founder: key,
          mailed: r.mailed,
          link: r.link,
          note: r.mailed
            ? "Cohold emailed them the link. It works once, for whoever opens it first: share it only with them."
            : "Cohold couldn't send the email. Send them this link yourself; it works once, for whoever opens it first.",
        });
      }),
    );

    server.registerTool(
      "prepare_charter_signing",
      {
        title: "Prepare the charter for signing",
        description:
          "Locks a draft you started into its formation record, for every founder to sign. Every founder must have joined with a key first. Answers the link where each founder signs; the venture exists once all have.",
        inputSchema: { draft: draftArg },
        annotations: PREPARE,
      },
      guarded(async ({ draft }) => {
        const d = await ownDraft(draft);
        if (d.status === "signing" && d.record_id) {
          const r = await getRecord(d.record_id);
          if (r) return ok(prepared(c, "formation", r.id, r.body, null));
        }
        const id = await freezeDraft(d.id, p);
        const r = await getRecord(id);
        if (!r) throw new Error("the formation record vanished");
        await auditAct(c, "prepare_charter_signing", { draft: d.id, record: id });
        return ok(prepared(c, "formation", id, r.body, null));
      }),
    );

    /** Stores a record to collect signatures on, as the site's pages do, and says where to sign. */
    async function prepare(tool: string, what: string, body: RecordBody, s: VentureState) {
      const { record } = await createRecord(body, p.personId);
      await auditAct(c, tool, { venture: s.venture, record: record.id });
      return ok(prepared(c, what, record.id, record.body, s));
    }

    const kinds = Object.keys(KIND_WORDS) as Kind[];
    server.registerTool(
      "prepare_proposal",
      {
        title: "Prepare a vote",
        description: `Prepares a proposal (a vote) for you to sign and open. Only an owner with votes or a seated founder can open one. kind is what happens if it passes: ${kinds.map((k) => `${k} (${KIND_WORDS[k]})`).join(", ")}. Fill in the fields that kind needs.`,
        inputSchema: {
          venture: ventureArg,
          title: z.string().min(1).max(140),
          text: z.string().max(20_000).optional().describe("Why: what owners should know."),
          kind: z.enum(kinds as [Kind, ...Kind[]]).optional(),
          decision: z
            .enum(DECISIONS as unknown as [DecisionKey, ...DecisionKey[]])
            .optional()
            .describe(
              "Which of the charter's decision rules decides it. Defaults to the usual one for the kind.",
            ),
          voting_blocks: z
            .number()
            .int()
            .min(1)
            .optional()
            .describe(
              "How long voting stays open, in blocks (1,008 is about a week). At least the charter's minimum.",
            ),
          charter_changes: z
            .record(z.string(), z.unknown())
            .optional()
            .describe("For amend: charter fields to change, merged into the current charter."),
          holder_address: z
            .string()
            .max(100)
            .optional()
            .describe("For issue: the new holder's Bitcoin address. They sign to accept."),
          holder_name: z.string().max(100).optional(),
          shares: z.number().int().min(1).optional().describe("For issue: how many shares."),
          vest: z
            .boolean()
            .optional()
            .describe("For issue: vest over 4 years with a 1-year cliff."),
          founder_address: z
            .string()
            .max(100)
            .optional()
            .describe("For remove_founder and renew_founder: the founder's address."),
          new_founder: z
            .object({
              address: z.string().max(100),
              name: z.string().max(100),
              role: z.string().max(100).optional(),
            })
            .optional()
            .describe("For appoint_founder."),
          sats: z.number().int().min(1).optional().describe("For spend."),
          to: z.string().max(200).optional().describe("For spend: who is paid."),
          purpose: z.string().max(500).optional().describe("For spend."),
        },
        annotations: PREPARE,
      },
      guarded(async (a) => {
        const { view } = await loadVenture(a.venture);
        const s = view.now;
        const tip = view.tip;
        const mayOpen = p.addresses.some(
          (k) =>
            (s.holders.find((h) => h.address === k)?.votes ?? 0) > 0 ||
            s.seats.some((x) => x.address === k && x.status === "seated"),
        );
        if (!mayOpen)
          return no(
            `Only owners with votes and seated founders of ${s.name} can open a vote, and none of your keys is one.`,
          );
        const kind = a.kind ?? "none";
        const decision = a.decision ?? (DECISIONS_FOR[kind][0] as DecisionKey);
        if (!DECISIONS_FOR[kind].includes(decision))
          return no(`A ${kind} vote is decided as one of: ${DECISIONS_FOR[kind].join(", ")}.`);
        const need = (v: unknown, what: string) => {
          if (v === undefined || v === "")
            throw new RecordError(400, `A ${kind} vote needs ${what}.`);
        };
        let action: Action | null = null;
        if (kind === "amend") {
          need(a.charter_changes, "charter_changes");
          action = {
            type: "amend",
            charter: charterWith(s.charter, a.charter_changes ?? {}, s.charter.version + 1),
          };
        } else if (kind === "issue") {
          need(a.holder_address, "holder_address");
          need(a.shares, "shares");
          action = {
            type: "issue",
            issuances: [
              {
                holder: (a.holder_address ?? "").trim(),
                name: (a.holder_name ?? "").trim(),
                class: s.charter.classes[0]?.id ?? "common",
                shares: a.shares ?? 0,
                vesting: a.vest ? { start: tip, ...STANDARD_VESTING, milestones: [] } : null,
                register_ref: "",
              },
            ],
          };
        } else if (kind === "remove_founder" || kind === "renew_founder") {
          need(a.founder_address, "founder_address");
          const seat = s.seats.find((x) => x.address === a.founder_address);
          if (!seat)
            return no("That address holds no founder seat here. get_venture lists the founders.");
          action =
            kind === "remove_founder"
              ? { type: "remove_founder", address: seat.address }
              : { type: "renew_founder", address: seat.address, term: seat.term + 1 };
        } else if (kind === "appoint_founder") {
          need(a.new_founder, "new_founder");
          const f = a.new_founder ?? { address: "", name: "" };
          action = {
            type: "appoint_founder",
            founder: {
              address: f.address.trim(),
              name: f.name.trim(),
              role: f.role?.trim() || "Founder",
            },
          };
        } else if (kind === "spend") {
          need(a.sats, "sats");
          need(a.to, "to");
          action = {
            type: "spend",
            sats: a.sats ?? 0,
            to: (a.to ?? "").trim(),
            purpose: (a.purpose ?? "").trim(),
          };
        }
        const min = s.charter.voting.min_period_blocks;
        const period = Math.max(min, a.voting_blocks ?? Math.max(min, 1008));
        return prepare(
          "prepare_proposal",
          "proposal",
          {
            cohold: 1,
            type: "proposal",
            venture: s.venture,
            prev: s.head,
            height: tip,
            decision,
            title: a.title.trim(),
            text: (a.text ?? "").trim(),
            action,
            closes: tip + period,
          },
          s,
        );
      }),
    );

    server.registerTool(
      "prepare_ballot",
      {
        title: "Prepare a ballot",
        description:
          "Prepares your ballot on an open vote, for you to sign. It counts once Bitcoin anchors it before the vote closes, which takes an hour or two. If several of your keys can vote, name one; each votes separately.",
        inputSchema: {
          venture: ventureArg,
          proposal: recordIdArg,
          choice: z.enum(["yes", "no", "abstain"]),
          voter: z.string().max(100).optional().describe("Which of your keys votes."),
        },
        annotations: PREPARE,
      },
      guarded(async (a) => {
        const { v, view } = await loadVenture(a.venture);
        const pr = view.now.proposals.find((x) => x.id === a.proposal);
        if (!pr) return no("That isn't a vote in this venture.");
        if (pr.status !== "open" || view.tip > pr.closes) return no("This vote has closed.");
        const voters = p.addresses.filter((k) => !ballotProblem(view, v.id, pr.id, k));
        if (a.voter && !p.addresses.includes(a.voter)) return no("That key isn't one of yours.");
        const voter = a.voter ?? voters[0];
        if (!voter || !voters.includes(voter))
          return no(
            `None of your keys can vote on this one${p.addresses[0] ? `: ${ballotProblem(view, v.id, pr.id, a.voter ?? p.addresses[0]) ?? "no votes"}` : ": you have no signing key yet"}.`,
          );
        return prepare(
          "prepare_ballot",
          "ballot",
          {
            cohold: 1,
            type: "ballot",
            venture: v.id,
            proposal: pr.id,
            voter,
            choice: a.choice,
          },
          view.now,
        );
      }),
    );

    server.registerTool(
      "prepare_result",
      {
        title: "Prepare a vote's result",
        description:
          "Prepares the resolution that records a vote's result: after it closes, from the ballots Bitcoin confirmed; before, once the yes votes already carry it. Anyone can sign it; the register checks the count.",
        inputSchema: { venture: ventureArg, proposal: recordIdArg },
        annotations: PREPARE,
      },
      guarded(async (a) => {
        const { view } = await loadVenture(a.venture);
        const res = resultNow(view.now, view.confirmed, a.proposal, view.tip);
        if (res === null)
          return no(
            view.now.proposals.some((x) => x.id === a.proposal)
              ? "Not yet: Bitcoin hasn't confirmed the proposal."
              : "That isn't a vote in this venture.",
          );
        if (!res.ok) return no(res.why);
        return prepare("prepare_result", "resolution", res.body, view.now);
      }),
    );

    server.registerTool(
      "prepare_issue",
      {
        title: "Prepare a voted issue of shares",
        description:
          "For a vote to issue shares that passed: prepares the issue entry the registrar signs to carry it out, which each new holder signs to accept.",
        inputSchema: { venture: ventureArg, proposal: recordIdArg },
        annotations: PREPARE,
      },
      guarded(async (a) => {
        const { view } = await loadVenture(a.venture);
        const pr = view.now.proposals.find((x) => x.id === a.proposal);
        if (!pr) return no("That isn't a vote in this venture.");
        const body = carryOutFor(view.now, pr, view.tip);
        if (!body)
          return no(
            pr.issued
              ? "Those shares are already issued."
              : "Only a passed, recorded vote to issue shares can be carried out.",
          );
        return prepare("prepare_issue", "issue", body, view.now);
      }),
    );

    server.registerTool(
      "prepare_update",
      {
        title: "Prepare a founders' update",
        description:
          "Prepares a signed update for the venture's owners, for you to sign as a seated founder. It changes nothing in the register; owners see it on the venture page, dated by Bitcoin.",
        inputSchema: {
          venture: ventureArg,
          title: z.string().min(1).max(200),
          text: z.string().min(1).max(50_000),
        },
        annotations: PREPARE,
      },
      guarded(async (a) => {
        const { view } = await loadVenture(a.venture);
        const s = view.now;
        if (!s.seats.some((x) => x.status === "seated" && p.addresses.includes(x.address)))
          return no(
            "Only a seated founder can post an update, and none of your keys holds a seat here.",
          );
        return prepare(
          "prepare_update",
          "update",
          {
            cohold: 1,
            type: "update",
            venture: s.venture,
            title: a.title.trim(),
            text: a.text.trim(),
            height: view.tip,
          },
          s,
        );
      }),
    );

    server.registerTool(
      "prepare_key_change",
      {
        title: "Prepare a move to a new key",
        description:
          "Prepares moving everything one of your keys holds in a venture (shares, vesting, a founder seat) to another of your keys. Both keys sign, and so does the registrar. Add the new key on cohold.space/key first.",
        inputSchema: {
          venture: ventureArg,
          from: z.string().max(100).describe("Your key that holds shares or a seat here."),
          to: z.string().max(100).describe("Another of your keys."),
        },
        annotations: PREPARE,
      },
      guarded(async (a) => {
        const { view } = await loadVenture(a.venture);
        const s = view.now;
        const mine = yourPart(s, p);
        const owned = new Set([
          ...mine.holdings.map((h) => h.address),
          ...mine.seats.filter((x) => x.status === "seated").map((x) => x.address),
        ]);
        if (!owned.has(a.from))
          return no("`from` must be one of your keys that holds shares or a seat here.");
        if (a.to === a.from || !p.addresses.includes(a.to))
          return no(`\`to\` must be another of your own keys. Add one at ${c.origin}/key first.`);
        return prepare(
          "prepare_key_change",
          "rekey",
          {
            cohold: 1,
            type: "rekey",
            venture: s.venture,
            prev: s.head,
            height: view.tip,
            from: a.from,
            to: a.to,
          },
          s,
        );
      }),
    );

    server.registerTool(
      "prepare_resignation",
      {
        title: "Prepare a founder's resignation",
        description:
          "Prepares your resignation from a founder seat, for you to sign. It can't be undone except by a vote to appoint you again. Vested shares stay yours; the charter says what happens to unvested ones.",
        inputSchema: {
          venture: ventureArg,
          address: z
            .string()
            .max(100)
            .optional()
            .describe("The seat's key, if you hold more than one."),
        },
        annotations: { ...PREPARE, destructiveHint: true },
      },
      guarded(async (a) => {
        const { view } = await loadVenture(a.venture);
        const s = view.now;
        const seats = s.seats.filter(
          (x) => x.status === "seated" && p.addresses.includes(x.address),
        );
        const seat = a.address ? seats.find((x) => x.address === a.address) : seats[0];
        if (!seat) return no("None of your keys holds a seat here.");
        if (!a.address && seats.length > 1)
          return no(`You hold ${String(seats.length)} seats here: name one with address.`);
        return prepare(
          "prepare_resignation",
          "resign",
          {
            cohold: 1,
            type: "resign",
            venture: s.venture,
            prev: s.head,
            height: view.tip,
            address: seat.address,
          },
          s,
        );
      }),
    );
  }

  // -------------------------------------------------------------------------------------------
  // The owner's tools
  // -------------------------------------------------------------------------------------------
  if (can("owner") && isOwner(p)) {
    server.registerTool(
      "owner_overview",
      {
        title: "Owner: overview",
        description:
          "Counts for the whole site: people, sign-ups today, people active this week, ventures, drafts, records collecting signatures, connected apps.",
        annotations: READ,
      },
      guarded(async () => {
        const snap = await ownerDeps.snapshot();
        const [r] = await pg()<
          {
            ventures: number;
            drafts: number;
            collecting: number;
            pending_anchors: number;
            apps: number;
          }[]
        >`select (select count(*) from cohold.ventures)::int as ventures,
                 (select count(*) from cohold.drafts where status in ('editing', 'signing'))::int as drafts,
                 (select count(*) from cohold.records where published_at is null and withdrawn_at is null)::int as collecting,
                 (select count(*) from cohold.anchors where status <> 'confirmed')::int as pending_anchors,
                 (select count(*) from cohold.oauth_grants where revoked_at is null)::int as apps`;
        await auditAct(c, "owner_overview", {});
        return ok({
          people: snap.total,
          joined_today: snap.newToday,
          active_last_7_days: snap.active7d,
          ventures: r?.ventures ?? 0,
          drafts_open: r?.drafts ?? 0,
          records_collecting_signatures: r?.collecting ?? 0,
          anchors_waiting_for_bitcoin: r?.pending_anchors ?? 0,
          connected_apps: r?.apps ?? 0,
        });
      }),
    );

    server.registerTool(
      "owner_find_person",
      {
        title: "Owner: find a person",
        description:
          "Finds people by id, email or display name (up to 25), with when they joined and were last seen.",
        inputSchema: { query: z.string().min(1).max(200) },
        annotations: READ,
      },
      guarded(async ({ query }) => {
        await auditAct(c, "owner_find_person", {});
        return ok(await ownerDeps.people(query.trim()));
      }),
    );

    server.registerTool(
      "owner_sign_out_person",
      {
        title: "Owner: sign a person out everywhere",
        description:
          "Gives the link to the person's page on the owner's desk, where the owner signs them out of every session and app with one press. It doesn't act by itself: an assistant that reads text other people wrote must not be able to lock someone out on that text's say-so.",
        inputSchema: {
          person: z
            .string()
            .regex(/^p_[A-Za-z0-9]{14}$/)
            .describe("The person's id (p_...), from owner_find_person."),
        },
        annotations: READ,
      },
      guarded(async ({ person }) => {
        await auditAct(c, "owner_sign_out_person", { person, prepared: true });
        return ok({
          person,
          confirm_at: `${c.origin}/admin/people/${person}`,
          say: "Open this on the owner's desk and press Sign out everywhere to end their sessions and apps.",
        });
      }),
    );
  }

  // -------------------------------------------------------------------------------------------
  // Prompts: ready-made asks an app can offer (Claude lists them in its + menu)
  // -------------------------------------------------------------------------------------------
  const ask = (text: string) => ({
    messages: [{ role: "user" as const, content: { type: "text" as const, text } }],
  });
  if (can("read")) {
    server.registerPrompt(
      "whats_waiting_for_me",
      {
        title: "What's waiting for me",
        description: "Everything on Cohold that needs your signature or your vote, soonest first.",
      },
      () =>
        ask(
          "On Cohold, find everything waiting on me: records my keys still have to sign (my_pending_signatures), open votes in my ventures (my_ventures, then get_vote for each) that I can still vote in, and drafts I'm a founder in that are being signed (my_drafts). List them soonest deadline first, each as one plain sentence saying what it does, with its link. Don't prepare anything new.",
        ),
    );
    server.registerPrompt(
      "explain_venture",
      {
        title: "Explain a venture",
        description:
          "A venture's owners, seats, rules and open votes in plain words, checked independently.",
        argsSchema: {
          venture: z.string().describe("The venture's name, slug or cohold.space page URL."),
        },
      },
      ({ venture }) =>
        ask(
          `Explain the Cohold venture "${venture}" in plain words (find it with search_ventures if that isn't its slug): who owns what and how much has vested, who holds founder seats and until when, how each kind of decision is made under its charter, any open votes and what passing takes, and what falls due next (get_venture, venture_clock). Then check it independently with verify_venture and tell me whether the state roots match.`,
        ),
    );
  }
  if (can("prepare")) {
    server.registerPrompt(
      "start_a_venture",
      {
        title: "Start a venture",
        description:
          "Draft a venture's charter together: founders, shares, vesting and how decisions are made.",
        argsSchema: {
          idea: z.string().optional().describe("What the venture does, in a sentence."),
        },
      },
      ({ idea }) =>
        ask(
          `Help me set up a new venture on Cohold${idea ? ` for this: ${idea}` : ""}. Ask me a few questions at a time for its name, each founder's name, role, shares and vesting, and how decisions should be made. Then draft it (create_draft, edit_draft), check what still stops it from being signed (get_draft), and tell me plainly about any findings on the charter. Invite co-founders by email only when I say to (invite_cofounder). When it's ready, prepare it for signing (prepare_charter_signing) and give me the link: I sign there with my own key.`,
        ),
    );
  }

  return server;
}
