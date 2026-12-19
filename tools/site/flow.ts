// Drives Phase 1 in a real browser, as two founders with a browser context and a passkey each:
// A joins with a passkey, starts a venture, sets two founders with their shares and invites B; B
// opens the invitation, joins with their own passkey and accepts; A locks the charter and both sign
// it on the signing page, which must first show the stamp text, the record id and the record's
// bytes. The venture page must list both owners and say the browser's own fold "matches Cohold's"
// state root, and /verify must find no problems. Then A opens a general resolution, both vote yes,
// the result is recorded, and it reads as passed. web/scripts/smoke.ts runs the same flow over HTTP.
//
// Passkeys are CDP virtual authenticators with PRF (hmac-secret), one per context. A signing key
// must come from the passkey's PRF output (web/lib/keys.ts): a device key, or a key of any other
// kind, fails the run. Each step is asserted on what the page shows and shot into --out as
// <nn>-<step>.png. The first failure stops the run, shoots both pages and exits 1.
//
//   ~/.claude/claude-core/bin/heavy node tools/site/flow.ts --url URL [--out DIR]
//
// The run writes to the database the server uses, so at its end, pass or fail, what it made (the
// venture with its records, stamps and anchors, the drafts, the invitation and both people) is
// deleted by web/scripts/forget-venture.ts, which reads MIGRATE_DATABASE_URL from the repository's
// .env. People are named "Flow Test A <run>" so the cleanup touches nobody else. Chromium stays on
// SwiftShader (CHROMIUM_ARGS). Prints JSON last: the venture, the output dir and the shots.
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type Browser, type CDPSession, chromium, type Locator, type Page } from "playwright-core";
import { CHROMIUM_ARGS, withoutHotReload } from "../lib/chromium.ts";

/** How long a step may wait for the page: a dev server compiles each route on its first visit. */
const WAIT = 90_000;

const { values } = parseArgs({ options: { url: { type: "string" }, out: { type: "string" } } });
if (values.url === undefined) {
  console.error("usage: node tools/site/flow.ts --url URL [--out DIR]");
  process.exit(2);
}
const base = values.url.replace(/\/$/, "");
const root = resolve(import.meta.dirname, "../..");
/** Marks this run's people, so the cleanup deletes them and nobody else. */
const run = randomBytes(3).toString("hex");
const out = resolve(values.out ?? join(tmpdir(), `cohold-flow-${run}`));
mkdirSync(out, { recursive: true });

const VENTURE = "Browser Test Co.";
const A_NAME = `Flow Test A ${run}`;
const B_NAME = `Flow Test B ${run}`;
const B_EMAIL = `flow-b-${run}@example.com`;
const PROPOSAL = "Adopt the founders' operating plan for 2027";

const sha256 = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

/** A failed expectation: its message is the report. */
class Failed extends Error {}
function check(ok: unknown, what: string): asserts ok {
  if (!ok) throw new Failed(what);
}

interface Founder {
  /** "a" or "b", for file names and the report. */
  who: string;
  name: string;
  page: Page;
  cdp: CDPSession;
  authenticator: string;
  /** The signing key's address, once the founder has one. */
  address: string;
  /** Errors the page logged or threw, for the report. */
  errors: string[];
}

let step = "starting";
/**
 * What breaks a page, from either founder: an uncaught error, or a hydration error (the browser
 * rendered something other than the server). The next step to finish fails on it.
 */
const broken: string[] = [];
let slug: string | undefined;
const shots: string[] = [];

/** A context of its own with a virtual passkey authenticator that answers PRF. */
async function founder(browser: Browser, who: string, name: string): Promise<Founder> {
  const context = await withoutHotReload(
    await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
      reducedMotion: "reduce",
    }),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT);
  page.setDefaultNavigationTimeout(WAIT);
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable", { enableUI: false });
  const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
      hasPrf: true,
    },
  });
  const errors: string[] = [];
  const path = () => new URL(page.url()).pathname;
  page.on("pageerror", (e) => {
    errors.push(`${path()}: ${e.message}`);
    broken.push(`${who} ${path()}: uncaught ${e.stack ?? e.message}`);
  });
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    errors.push(`${path()}: ${m.text().slice(0, 4000)}`);
    if (/hydrat/i.test(m.text())) broken.push(`${who} ${path()}: ${m.text().slice(0, 4000)}`);
  });
  // The slug also comes back from the signature that formed the venture: kept for the cleanup,
  // in case the page fails before it shows the venture.
  page.on("response", async (r) => {
    if (!/\/api\/records\/[0-9a-f]{64}\/stamps$/.test(r.url()) || !r.ok()) return;
    const s = ((await r.json().catch(() => ({}))) as { slug?: unknown }).slug;
    if (typeof s === "string") slug ??= s;
  });
  return { who, name, page, cdp, authenticator: authenticatorId, address: "", errors };
}

/** Saves the page whole (a capture taller than 8,000 px wraps under SwiftShader: then the top). */
async function shot(page: Page, name: string): Promise<void> {
  check(broken.length === 0, `a page broke: ${broken[0]}`);
  const file = join(out, `${String(shots.length + 1).padStart(2, "0")}-${name}.png`);
  // Once React has hydrated the page, and without touching inputs' inline style to hide the
  // caret: a page hydrating mid-capture would find markup the server never sent.
  await hydrated(page.locator("main"));
  const tall = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.screenshot({ path: file, fullPage: tall <= 8000, caret: "initial", timeout: 120_000 });
  shots.push(file);
  console.log(`flow: ${step}: ok (${file})`);
}

/**
 * Waits for `wait`; an error the page shows first (role=alert in main) fails the step with the
 * page's own words, and a timeout fails it naming `what`.
 */
async function until(page: Page, what: string, wait: Promise<unknown>): Promise<void> {
  const alert = page.locator("main").getByRole("alert").first();
  const said = alert.waitFor({ state: "visible", timeout: WAIT }).then(
    async () => {
      throw new Failed(
        `the page said "${((await alert.textContent()) ?? "").trim()}" instead of ${what}`,
      );
    },
    () => new Promise<never>(() => {}),
  );
  try {
    await Promise.race([wait, said]);
  } catch (e) {
    if (e instanceof Failed) throw e;
    throw new Failed(
      `no ${what} at ${page.url()} (${e instanceof Error ? e.message.split("\n")[0] : String(e)})`,
    );
  }
}
const see = (page: Page, target: Locator, what: string) =>
  until(page, what, target.first().waitFor({ state: "visible", timeout: WAIT }));
const reach = (page: Page, url: RegExp, what: string) =>
  until(page, what, page.waitForURL(url, { timeout: WAIT }));

/** Waits until React has hydrated the element: a click or a fill before that is lost. */
async function hydrated(target: Locator): Promise<Locator> {
  await target.waitFor({ state: "visible" });
  const live = await target.evaluate(async (el) => {
    for (let i = 0; i < 600; i++) {
      if (Object.keys(el).some((k) => k.startsWith("__reactProps$"))) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  });
  check(live, `the page never came alive (React did not hydrate ${String(target)})`);
  return target;
}
const press = async (target: Locator) => (await hydrated(target)).click();
const enter = async (target: Locator, text: string) => (await hydrated(target)).fill(text);

/** A section of the page by its heading. */
const section = (page: Page, heading: string) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: heading }) });

/** Joins on /signin with a new passkey and the founder's name. */
async function joinWithPasskey(f: Founder): Promise<void> {
  const { page } = f;
  await see(page, page.getByRole("heading", { name: "Sign in or join" }), "sign-in page");
  await page.getByRole("button", { name: "Create an account" }).click();
  await enter(page.getByLabel("The name you sign with"), f.name);
  await press(page.getByRole("button", { name: "Make my passkey and join" }));
}

/**
 * The founder's signing keys on /key: exactly one, a passkey key, made from the passkey's PRF
 * output. A device key (the fallback for passkeys without PRF) would be listed as "device" and kept
 * in this browser's storage; either fails. Answers the key's address.
 */
async function passkeyKey(f: Founder): Promise<string> {
  const { page } = f;
  await page.goto(`${base}/key`);
  const keys = section(page, "Your signing keys").getByRole("listitem");
  await see(page, keys, "signing key listed on /key");
  const rows = (await keys.allTextContents()).map((t) => t.replace(/\s+/g, " ").trim());
  check(rows.length === 1, `${f.name} should have one signing key, not: ${rows.join("; ")}`);
  const [, kind, address] = /^(\w+) (bc1p[a-z0-9]{58})\b/.exec(rows[0] ?? "") ?? [];
  check(
    kind === "passkey" && address,
    `${f.name}'s key is not made from the passkey's PRF: /key lists "${rows[0]}"`,
  );
  const stored = await page.evaluate(() => localStorage.getItem("cohold.device-keys"));
  check(!stored || stored === "[]", `a device key was kept in ${f.name}'s browser: ${stored}`);
  const { credentials } = await f.cdp.send("WebAuthn.getCredentials", {
    authenticatorId: f.authenticator,
  });
  const host = new URL(base).hostname;
  check(
    credentials.length === 1 &&
      credentials[0]?.rpId === host &&
      credentials[0].isResidentCredential,
    `${f.name}'s authenticator should hold one discoverable passkey for ${host}, not ${String(credentials.length)}`,
  );
  return address;
}

/**
 * On a record's page: checks it shows what the key will sign before anything is signed (the
 * record id; the stamp text naming this key and the record's hash; the stamp id, which is the
 * SHA-256 of that text; the record bytes, which hash to the record id), then signs with the
 * founder's passkey. Answers the record id.
 */
async function signHere(f: Founder, title: string): Promise<string> {
  const { page } = f;
  const id = /\/r\/([0-9a-f]{64})$/.exec(page.url())?.[1];
  check(id, `not on a record's page: ${page.url()}`);
  await see(page, page.getByRole("heading", { name: title, level: 1 }), `"${title}" page`);
  await see(page, page.getByText(`Record ${id}`, { exact: true }), "record id");
  await see(page, page.getByText(`With your passkey key ${f.address}`), "passkey key to sign with");
  await page.getByText("Exactly what your key signs").click();
  const pres = page.locator("details pre");
  const stamp = pres.filter({ hasText: /^oc-stamp:v1\n/ });
  await see(page, stamp, "stamp text");
  const message = (await stamp.textContent()) ?? "";
  const bytes = (await pres.filter({ hasNotText: /^oc-stamp:v1\n/ }).textContent()) ?? "";
  for (const line of [
    `address: ${f.address}`,
    `content_hash: sha256:${id}`,
    `content_length: ${String(Buffer.byteLength(bytes))}`,
  ])
    check(message.split("\n").includes(line), `the stamp text lacks "${line}":\n${message}`);
  check(sha256(bytes) === id, "the record bytes shown don't hash to the record id");
  await see(page, page.getByText(`Stamp id: ${sha256(message)}`), "stamp id of the stamp text");
  await shot(page, `${f.who}-reviews-${title.toLowerCase().replace(/\W+/g, "-")}`);
  const ack = page.getByRole("checkbox", { name: /clause\(s\) marked dangerous/ });
  if (await ack.count()) await (await hydrated(ack)).check();
  await press(page.getByRole("button", { name: "Sign with my passkey" }));
  return id;
}

/** A record that needed one more signature, now published. */
async function published(f: Founder): Promise<void> {
  await see(f.page, f.page.getByText("Every signature is in."), "published record");
}

/**
 * The venture page: both owners with their shares, the root the browser folded matching Cohold's,
 * and the page live (its time travel folds again in the browser). Answers the state root and the
 * block it is at.
 */
async function ventureMatches(f: Founder): Promise<{ root: string; block: string }> {
  const { page } = f;
  await see(page, page.getByRole("heading", { name: VENTURE, level: 1 }), "venture page");
  const owners = section(page, "Who owns it");
  for (const [name, shares] of [
    [A_NAME, "6,000,000"],
    [B_NAME, "4,000,000"],
  ] as const) {
    const row = owners.getByRole("row").filter({ hasText: name });
    await see(page, row, `${name} among the owners`);
    check((await row.textContent())?.includes(shares), `${name} should hold ${shares} shares`);
  }
  // On the focused time travel slider, } projects a year ahead, which only a hydrated page can do;
  // n comes back. The keys work only there (WCAG 2.2, SC 2.1.4), so pressing } elsewhere must not.
  const ahead = page.getByText(/^A projection .* ahead/);
  await hydrated(page.getByRole("button", { name: "Now" }));
  await page.locator("h1").first().click();
  await page.keyboard.press("}");
  check(!(await ahead.isVisible()), "} outside the slider should do nothing");
  await page.getByRole("slider", { name: "As of" }).focus();
  await page.keyboard.press("}");
  await see(page, ahead, "projection a year ahead (the page is not live)");
  await page.keyboard.press("n");
  await ahead.waitFor({ state: "hidden" });
  const own = section(page, "Check it yourself");
  await see(page, own.getByText("matches Cohold's"), `"matches Cohold's" state root`);
  // The root is the panel's hash paragraph; the witness's address beside it is a hash span.
  const root = ((await own.locator("p.hash").textContent()) ?? "").trim();
  check(/^[0-9a-f]{64}$/.test(root), `no state root on the venture page: "${root}"`);
  await see(page, own.getByText(/^Witness bc1p/), "the witness named beside the state root");
  const block = /block ([\d,]+)/.exec((await page.locator("output[for=at]").textContent()) ?? "");
  return { root, block: block?.[1] ?? "" };
}

/** /verify in the browser: every signature verifies, nothing is a problem, the same root. */
async function verifies(f: Founder, signatures: number, at: { root: string; block: string }) {
  const { page } = f;
  await page.goto(`${base}/verify?v=${slug}`);
  const steps = page.locator("main ol li");
  await see(page, page.getByRole("heading", { name: "State root" }), "rebuilt state on /verify");
  const said = (await steps.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  check(said.length === 4 && said.every((s) => / ok\b/.test(s)), `/verify: ${said.join("; ")}`);
  check(
    said.some((s) => s.includes(`${String(signatures)} signatures verify`)),
    `/verify should count ${String(signatures)} signatures: ${said.join("; ")}`,
  );
  check(
    (await page.getByRole("heading", { name: "Problems" }).count()) === 0,
    `/verify lists problems: ${await page.locator("main").textContent()}`,
  );
  const root = ((await section(page, "State root").locator(".hash").textContent()) ?? "").trim();
  const block = /as of block ([\d,]+)/.exec(said.join(" "))?.[1];
  // The root folds the register at a height: compare only when both pages read the same tip.
  if (block === at.block) check(root === at.root, `/verify's root ${root} differs from ${at.root}`);
  else
    console.log(
      `flow: /verify read block ${block}, the venture page ${at.block}: roots not compared`,
    );
}

/** Opens the proposal from the venture page and votes yes, then signs the ballot. */
async function voteYes(f: Founder, pid: string): Promise<void> {
  const { page } = f;
  await page.goto(`${base}/v/${slug}`);
  await press(page.getByRole("link", { name: PROPOSAL }));
  await reach(page, new RegExp(`/v/${slug}/p/${pid}$`), "proposal page");
  await see(page, page.getByRole("heading", { name: "Your vote" }), "a vote to cast");
  await press(page.getByRole("button", { name: "Yes", exact: true }));
  await reach(page, /\/r\/[0-9a-f]{64}$/, "ballot to sign");
  await signHere(f, "Cast a vote");
  await published(f);
}

const founders: Founder[] = [];
// Named first, so a run stopped part way can still be cleaned up by hand with these names.
console.log(`flow: run ${run}: people "${A_NAME}" and "${B_NAME}", shots in ${out}`);
const browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS });
let failure: string | undefined;
try {
  const a = await founder(browser, "a", A_NAME);
  const b = await founder(browser, "b", B_NAME);
  founders.push(a, b);

  step = "1. A joins with a passkey";
  await a.page.goto(`${base}/signin`);
  await joinWithPasskey(a);
  await reach(a.page, /\/home$/, "home page after joining");
  await see(a.page, a.page.getByRole("heading", { name: A_NAME, level: 1 }), "A's desk");
  // Joining with a passkey names A and makes the signing key too, so the desk counts one key and
  // asks for no more setup.
  await see(a.page, a.page.getByText(/1 signing key/), "A's one signing key on the desk");
  check(
    (await a.page.getByText("Make your signing key").count()) === 0,
    "the desk still asks A for a signing key after a passkey join",
  );
  await shot(a.page, "a-home");
  a.address = await passkeyKey(a);
  await shot(a.page, "a-passkey-key");

  step = "1. A starts the venture and sets two founders";
  await a.page.goto(`${base}/home`);
  await press(a.page.getByRole("button", { name: "Start a venture" }).first());
  await reach(a.page, /\/drafts\/d_\w+$/, "charter builder");
  const draft = new URL(a.page.url()).pathname;
  // A fresh draft is the default charter: every decision line, and none marked as changed.
  const rules = section(a.page, "Who decides what");
  await see(a.page, rules.getByText("An ordinary resolution", { exact: true }), "decision lines");
  check(
    (await rules.getByText("changed", { exact: true }).count()) === 0,
    "a fresh draft marks default decisions as changed",
  );
  const venture = section(a.page, "The venture");
  await enter(venture.getByLabel("Name", { exact: true }), VENTURE);
  await enter(
    venture.getByLabel("One line about it"),
    "A browser test: two founders, two passkeys.",
  );
  const f1 = a.page.getByRole("group", { name: "Founder 1" });
  check(
    (await f1.getByLabel("Name", { exact: true }).inputValue()) === A_NAME,
    "the builder doesn't start with A as the first founder",
  );
  await see(a.page, f1.getByText(`${a.address} (you)`), "A's key on A's founder row");
  await enter(f1.getByLabel("Role"), "CEO");
  await enter(f1.getByLabel("Shares"), "6000000");
  await press(a.page.getByRole("button", { name: "Add a co-founder" }));
  const f2 = a.page.getByRole("group", { name: "Founder 2" });
  // The draft saves itself 0.7 s after the last change: wait for the save with all of it.
  const saved = a.page.waitForResponse((r) => {
    if (r.request().method() !== "PUT" || !r.url().endsWith(`/api${draft}`)) return false;
    const sent = r.request().postDataJSON() as { data: { founders: { shares: number }[] } };
    return sent.data.founders[1]?.shares === 4_000_000;
  });
  await enter(f2.getByLabel("Name", { exact: true }), B_NAME);
  await enter(f2.getByLabel("Role"), "CTO");
  await enter(f2.getByLabel("Shares"), "4000000");
  await until(a.page, "save of the two founders", saved);
  await see(a.page, a.page.getByText("Saved", { exact: true }), "draft saved");
  // What was saved is what comes back.
  await a.page.reload();
  check(
    (await venture.getByLabel("Name", { exact: true }).inputValue()) === VENTURE &&
      (await f2.getByLabel("Name", { exact: true }).inputValue()) === B_NAME &&
      (await f2.getByLabel("Shares").inputValue()).replaceAll(",", "") === "4000000",
    "the builder lost the venture's name or the second founder on reload",
  );
  await shot(a.page, "a-builder");

  step = "1. A invites B";
  await press(f2.getByRole("button", { name: "Invite", exact: true }));
  await enter(f2.getByLabel("Their email"), B_EMAIL);
  await press(f2.getByRole("button", { name: "Send invite" }));
  const note = f2.getByText(/You can also send them this link/);
  await see(a.page, note, "invitation link");
  const invited = (await note.textContent()) ?? "";
  const invite = /\/invite\/[\w-]{20,64}/.exec(invited)?.[0];
  check(invite, `no invitation link in "${invited}"`);
  await see(a.page, f2.getByText(`invited ${B_EMAIL}: waiting`), "B invited, waiting");
  await shot(a.page, "a-invites-b");

  step = "2. B opens the invitation and joins with a passkey";
  await b.page.goto(`${base}${invite}`);
  await see(b.page, b.page.getByRole("heading", { name: `Co-found ${VENTURE}` }), "invitation");
  await shot(b.page, "b-invitation");
  await press(b.page.getByRole("link", { name: "Sign in to accept" }));
  await reach(b.page, /\/signin\?next=/, "sign-in from the invitation");
  await joinWithPasskey(b);
  await reach(b.page, new RegExp(`${invite}$`), "invitation after joining");
  await see(b.page, b.page.getByText(/You'll sign with bc1p/), "B's key on the invitation");

  step = "2. B accepts";
  await press(b.page.getByRole("button", { name: "Join as a co-founder" }));
  await reach(b.page, new RegExp(`${draft}$`), "draft after accepting");
  await see(b.page, b.page.getByText("View only", { exact: true }), "B's view of the draft");
  b.address = await passkeyKey(b);
  await shot(b.page, "b-passkey-key");
  await b.page.goto(`${base}${draft}`);
  const bRow = b.page.getByRole("group", { name: "Founder 2" });
  await see(b.page, bRow.getByText(`${b.address} (you)`), "B's key on B's founder row");
  await shot(b.page, "b-accepted");

  step = "3. A locks the charter";
  await a.page.reload();
  await see(a.page, f2.getByText(b.address), "B's key on A's builder");
  await see(a.page, a.page.getByText("Ready", { exact: true }), "charter ready to lock");
  await press(a.page.getByRole("button", { name: "Lock the charter for signing" }));
  await reach(a.page, /\/r\/[0-9a-f]{64}$/, "formation to sign");

  step = "3. A signs the formation";
  const formation = await signHere(a, "Form the venture");
  const signatures = section(a.page, "Signatures").getByRole("listitem");
  await see(
    a.page,
    signatures.filter({ hasText: A_NAME }).getByText(/signed|anchored/),
    "A signed",
  );
  await see(a.page, signatures.filter({ hasText: B_NAME }).getByText("not yet"), "B still to sign");
  await shot(a.page, "a-signed-formation");

  step = "3. Opening the builder leaves the charter locked";
  // Any save unlocks a locked charter and voids its signatures. Opening the builder changes
  // nothing, so nothing may be saved: past the 0.7 s autosave the charter must still be locked
  // (and B can still sign it next).
  await a.page.goto(`${base}${draft}`);
  const locked = a.page.getByText("This charter is locked for signing.");
  await see(a.page, locked, "charter locked for signing");
  // A locked charter offers its own signing page, never a second lock: a second formation record
  // would split the founders' signatures between two.
  const review = await hydrated(
    a.page.getByRole("link", { name: "Review and sign the locked charter" }),
  );
  check(
    (await review.getAttribute("href")) === `/r/${formation}`,
    "the locked builder's link does not go to the record being signed",
  );
  await a.page.waitForTimeout(1500);
  check(
    (await locked.isVisible()) && (await a.page.getByText("Saved", { exact: true }).isVisible()),
    "opening the builder saved the draft, which unlocks the charter",
  );
  await shot(a.page, "a-builder-locked");

  step = "3. B signs the formation from home";
  await b.page.goto(`${base}/home`);
  const waiting = section(b.page, "Waiting for your signature").getByRole("listitem");
  await see(b.page, waiting.filter({ hasText: "Sign the charter" }), "charter waiting for B");
  await press(
    waiting.filter({ hasText: "Sign the charter" }).getByRole("link", { name: "Review" }),
  );
  await reach(b.page, new RegExp(`/r/${formation}$`), "formation from B's home");
  await signHere(b, "Form the venture");
  await reach(b.page, /\/v\/[a-z0-9-]+\?formed=1$/, "new venture's page");
  slug = new URL(b.page.url()).pathname.split("/")[2];

  step = "4. The venture page folds to Cohold's root";
  await see(b.page, b.page.getByText(/Every founder has signed\./), "formed notice");
  const formedAt = await ventureMatches(b);
  await shot(b.page, "b-venture-formed");
  await a.page.goto(`${base}/v/${slug}`);
  await ventureMatches(a);
  await shot(a.page, "a-venture");

  step = "4. /verify finds no problems";
  await verifies(a, 2, formedAt);
  await shot(a.page, "verify-formed");

  step = "5. A proposes a general resolution";
  await a.page.goto(`${base}/v/${slug}`);
  await press(a.page.getByRole("link", { name: "Propose a vote" }));
  await reach(a.page, new RegExp(`/v/${slug}/propose$`), "proposal form");
  const kind = a.page.getByLabel("What should happen if it passes?");
  await hydrated(kind);
  check((await kind.inputValue()) === "none", "a new proposal should start with no action");
  check(
    (await a.page.getByLabel("Decided as").inputValue()) === "general",
    "a new proposal should be decided as an ordinary resolution",
  );
  await enter(a.page.getByLabel("Title"), PROPOSAL);
  await enter(a.page.getByLabel("Why"), "Approve the plan as circulated. No automatic effect.");
  await shot(a.page, "a-proposes");
  await press(a.page.getByRole("button", { name: "Review and sign the proposal" }));
  await reach(a.page, /\/r\/[0-9a-f]{64}$/, "proposal to sign");
  const pid = await signHere(a, "Open a vote");
  await published(a);
  await shot(a.page, "a-signed-proposal");

  step = "5. Both vote yes";
  await voteYes(a, pid);
  await shot(a.page, "a-voted");
  await voteYes(b, pid);
  await shot(b.page, "b-voted");

  step = "5. B records the result";
  await b.page.goto(`${base}/v/${slug}/p/${pid}`);
  await see(b.page, b.page.getByText("Passing now", { exact: true }), "vote passing on consent");
  await press(b.page.getByRole("button", { name: "Record: passed" }));
  await reach(b.page, /\/r\/[0-9a-f]{64}$/, "result to sign");
  await signHere(b, "Record a vote's result");
  await published(b);
  await shot(b.page, "b-recorded-result");

  step = "5. The vote reads as passed";
  await a.page.goto(`${base}/v/${slug}/p/${pid}`);
  await see(a.page, a.page.getByText("Passed", { exact: true }), "vote passed");
  const ballots = section(a.page, "Ballots").getByRole("row");
  for (const name of [A_NAME, B_NAME]) {
    const row = ballots.filter({ hasText: name });
    await see(a.page, row, `${name}'s ballot`);
    const [, choice, , status] = await row.getByRole("cell").allTextContents();
    check(choice === "yes" && status?.includes("counts"), `${name}'s ballot: ${choice}, ${status}`);
  }
  await shot(a.page, "a-proposal-passed");
  await a.page.goto(`${base}/v/${slug}`);
  const vote = section(a.page, "Votes").getByRole("listitem").filter({ hasText: PROPOSAL });
  await see(a.page, vote.getByText("passed", { exact: true }), "vote passed on the venture page");
  const finalAt = await ventureMatches(a);
  await shot(a.page, "a-venture-passed");

  step = "5. /verify after the vote";
  await verifies(a, 6, finalAt);
  await shot(a.page, "verify-final");
} catch (e) {
  failure =
    e instanceof Failed ? e.message : e instanceof Error ? (e.stack ?? e.message) : String(e);
  for (const f of founders) {
    const file = join(out, `failed-${f.who}.png`);
    await f.page.screenshot({ path: file, fullPage: true }).catch(() => undefined);
    console.error(`flow: ${f.who} was at ${f.page.url()} (${file})`);
    for (const err of f.errors.slice(-5)) console.error(`flow: ${f.who} ${err}`);
  }
} finally {
  await browser.close();
}

// Whatever the run made goes, pass or fail.
const forget = spawnSync(
  process.execPath,
  [
    "--env-file=.env",
    "web/scripts/forget-venture.ts",
    slug ?? `browser-test-${run}`,
    "--people",
    `${A_NAME},${B_NAME}`,
  ],
  { cwd: root, stdio: "inherit" },
);
if (failure) {
  console.error(`flow: FAILED at "${step}": ${failure}`);
  process.exit(1);
}
if (forget.status !== 0) {
  console.error("flow: the flow passed but its cleanup failed: rows may be left in the database");
  process.exit(1);
}
// Errors a page logged that broke nothing, for a person to look at.
for (const f of founders) for (const e of f.errors) console.log(`flow: ${f.who} logged ${e}`);
console.log(JSON.stringify({ ok: true, base, venture: slug, out, shots }));
