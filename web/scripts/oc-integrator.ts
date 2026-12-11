/**
 * Cohold's own integrator account on orangecheck, made as any integrator makes one: a mainnet
 * wallet key Cohold generates and keeps in the checkout's .env only (COHOLD_OC_WALLET_KEY, never
 * in Vercel), signed in on ochk.app through its popup. The project for https://cohold.space lives
 * in that account until the owner accepts a move. Prints only the public address; keys that the
 * pages show once go straight into .env.
 *
 *   node web/scripts/oc-integrator.ts <step> [arg]
 *
 *   signin           sign in on ochk.app and keep the session (0600, outside the repo)
 *   look <path> [re] read a page of ochk.app: its text, buttons, links, fields and switches, or
 *                    only the text around each match of the pattern
 *   new [create]     the new-project form; with "create", make Cohold's project
 *   click <path> <button name>   press one button on a page (answering a re-proof if asked)
 *   connect <path>   make the Connect app and write OCHK_CONNECT_KEY to .env
 *   switch <path> <i>  flip the i-th switch on a page, then save
 *   secret <path>    show the signing secret on that page and write it to .env as OC_SIGNING_SECRET
 */
import { randomBytes } from "node:crypto";
import { appendFileSync, chmodSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { addressFromPrivateKey, signMessage } from "@orangecheck/bip322";
import { chromium, type Page } from "playwright-core";
import { CHROMIUM_ARGS } from "../../tools/lib/chromium.ts";

const ROOT = resolve(import.meta.dirname, "../..");
const ENV = join(ROOT, ".env");
const LOCAL = process.env.OC_INTEGRATOR_DIR ?? join(ROOT, ".local", "oc-integrator");
mkdirSync(LOCAL, { recursive: true, mode: 0o700 });

function envHas(name: string): string | undefined {
  const line = readFileSync(ENV, "utf8")
    .split("\n")
    .find((l) => l.startsWith(`${name}=`));
  return line?.slice(name.length + 1).trim() || undefined;
}

/** Cohold's wallet key: read from .env, or made once and appended there. Never printed. */
function walletKey(): string {
  const kept = envHas("COHOLD_OC_WALLET_KEY");
  if (kept && /^[0-9a-f]{64}$/.test(kept)) return kept;
  const made = randomBytes(32).toString("hex");
  appendFileSync(
    ENV,
    `\n# Cohold's own orangecheck integrator account (web/scripts/oc-integrator.ts). .env only.\nCOHOLD_OC_WALLET_KEY=${made}\n`,
  );
  return made;
}

const key = walletKey();
const address = addressFromPrivateKey(key, "p2wpkh", "mainnet");
console.log(`Cohold's integrator address: ${address}`);

let n = 0;
async function shot(p: Page, name: string) {
  await p
    .screenshot({
      path: join(LOCAL, `${String(++n).padStart(2, "0")}-${name}.png`),
      fullPage: true,
      timeout: 10_000,
    })
    .catch(() => console.log(`(no screenshot: ${name})`));
}

const SECRETS = /(occ_sk_|sk_live_|sk_test_|whsec_|ocs_)[A-Za-z0-9_-]+/g;
const mask = (s: string) => s.replace(SECRETS, "$1…").replace(/\s+/g, " ");

async function signIn(page: Page) {
  await page.goto("https://ochk.app/", { waitUntil: "load" });
  await page.waitForTimeout(2000);
  const popupOrPage = page.waitForEvent("popup", { timeout: 8000 }).catch(() => null);
  await page.getByRole("link", { name: "Sign in", exact: true }).first().click();
  const popup = (await popupOrPage) ?? page;
  await popup.waitForLoadState("load");
  await popup.waitForTimeout(2500);
  await popup.getByRole("tab", { name: "Bitcoin wallet" }).click();
  await popup.getByLabel("Bitcoin address").fill(address, { timeout: 30_000 });
  await popup.getByRole("button", { name: /Get the message to sign/ }).click();
  await popup.waitForTimeout(2500);
  const manual = popup.locator("[data-oc-signin-wallet-manual]");
  await manual.waitFor({ timeout: 30_000 });
  const message = await manual.getByLabel("Message to sign").inputValue();
  if (!message.includes(address)) throw new Error("the message to sign doesn't name our address");
  await manual.getByLabel("Signature").fill(signMessage(address, message, key));
  await manual.getByRole("button", { name: /Sign me in/ }).click();
  await popup.waitForTimeout(5000);
  await shot(popup, "signed-in");
  console.log("after sign-in:", popup.url());
}

/** Answers "Confirm it's you" (a sudo re-proof) by signing its challenge with Cohold's key. */
async function reproof(page: Page) {
  const dialog = page.getByRole("dialog");
  if (!(await dialog.count())) return;
  const field = dialog.getByLabel("Message to sign");
  if (!(await field.count())) return;
  const message = await field.inputValue();
  if (!message.includes("purpose: sudo") || !message.includes(address)) {
    throw new Error("the dialog's message isn't a sudo challenge for Cohold's address");
  }
  await dialog.getByLabel("Signature").fill(signMessage(address, message, key));
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await dialog.waitFor({ state: "detached", timeout: 30_000 }).catch(() => {});
}

async function describe(page: Page) {
  const text = mask((await page.locator("main").first().textContent()) ?? "");
  console.log(`== ${page.url()}\n${text.slice(0, 5000)}`);
  const list = async (role: "button" | "link" | "tab") =>
    (await page.getByRole(role).allTextContents()).map((t) => t.trim()).filter(Boolean);
  console.log("buttons:", await list("button"));
  console.log("links:", (await list("link")).slice(0, 50));
  console.log("tabs:", await list("tab"));
  console.log(
    "labels:",
    (await page.locator("label").allTextContents()).map((t) => mask(t)),
  );
  console.log(
    "switches:",
    await page
      .getByRole("switch")
      .evaluateAll((els) =>
        els.map(
          (e) =>
            `${e.getAttribute("aria-label") ?? e.textContent}=${e.getAttribute("aria-checked")}`,
        ),
      ),
  );
}

/** Reads the one element (or field) whose whole text matches `whole`: never the page's joined text. */
async function wholeValue(page: Page, whole: RegExp): Promise<string | null> {
  return page.evaluate((src) => {
    const re = new RegExp(src);
    for (const f of Array.from(document.querySelectorAll("input, textarea"))) {
      const v = (f as HTMLInputElement).value.trim();
      if (re.test(v)) return v;
    }
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      if (el.children.length) continue;
      const v = (el.textContent ?? "").trim();
      if (re.test(v)) return v;
    }
    return null;
  }, whole.source);
}

const step = process.argv[2] ?? "look";
const arg = process.argv[3] ?? "";
const STATE = join(LOCAL, "session.json");
const browser = await chromium.launch({ args: CHROMIUM_ARGS });
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  ...(existsSync(STATE) && step !== "signin" ? { storageState: STATE } : {}),
});
const page = await ctx.newPage();
const go = async (path: string) => {
  await page.goto(`https://ochk.app${path.startsWith("/") ? path : `/${path}`}`, {
    waitUntil: "load",
  });
  await page.waitForTimeout(3000);
};
try {
  if (step === "signin") {
    await signIn(page);
    await ctx.storageState({ path: STATE });
    chmodSync(STATE, 0o600);
  }
  if (step === "look") {
    await go(arg || "/me/projects");
    const find = process.argv[4];
    if (find) {
      // Only what surrounds each match of the pattern, for a long page.
      const text = mask((await page.locator("main").first().textContent()) ?? "");
      for (const m of text.matchAll(new RegExp(find, "gi")))
        console.log("..", text.slice(Math.max(0, (m.index ?? 0) - 120), (m.index ?? 0) + 280));
    } else await describe(page);
    await shot(page, "look");
  }
  if (step === "new") {
    await go("/me/projects/new");
    await describe(page);
    await page.getByLabel("Name").fill("Cohold");
    await page.getByLabel("Domain").fill("cohold.space");
    await page.getByRole("button", { name: "Next" }).click();
    await page.waitForTimeout(2500);
    await describe(page);
    await shot(page, "project-step2");
    if (arg === "create") {
      await page.getByText("Your own login", { exact: true }).click();
      await page.getByText("Off", { exact: true }).click();
      await shot(page, "project-chosen");
      await page.getByRole("button", { name: "Create project" }).click();
      await page.waitForTimeout(5000);
      await reproof(page);
      await page.waitForTimeout(2000);
      await shot(page, "project-made");
      await describe(page);
    }
  }
  if (step === "click") {
    const name = process.argv.slice(4).join(" ");
    await go(arg);
    await page.getByRole("button", { name, exact: true }).first().click();
    await page.waitForTimeout(3000);
    await reproof(page);
    await page.waitForTimeout(4000);
    await shot(page, `clicked-${name.replace(/\W+/g, "-")}`);
    await describe(page);
  }
  if (step === "switch") {
    // Flips the switch at that index (0-based), then saves if the page asks.
    await go(arg);
    const i = Number(process.argv[4] ?? "0");
    await page.getByRole("switch").nth(i).click();
    await page.waitForTimeout(1500);
    await reproof(page);
    const save = page.getByRole("button", { name: "Save", exact: true });
    if (await save.count()) {
      await save.first().click();
      await page.waitForTimeout(2500);
      await reproof(page);
    }
    await page.waitForTimeout(2500);
    await page.reload({ waitUntil: "load" });
    await page.waitForTimeout(3000);
    await shot(page, "switched");
    await describe(page);
  }
  if (step === "connect" || step === "secret") {
    const name = step === "connect" ? "OCHK_CONNECT_KEY" : "OC_SIGNING_SECRET";
    if (envHas(name)) throw new Error(`${name} is already in .env`);
    await go(arg);
    await page
      .getByRole("button", {
        name: step === "connect" ? "Create this project's Connect app" : "Show the secret",
      })
      .click();
    await page.waitForTimeout(2000);
    await reproof(page);
    await page.waitForTimeout(5000);
    const pattern = step === "connect" ? /^occ_sk_[A-Za-z0-9_-]{16,}$/ : /^[0-9a-f]{64}$/;
    const got = await wholeValue(page, pattern);
    if (!got) {
      await describe(page);
      throw new Error(`no ${name} on the page`);
    }
    appendFileSync(ENV, `${name}=${got}\n`);
    console.log(`${name} written to .env (…${got.slice(-4)})`);
  }
} finally {
  await ctx.storageState({ path: STATE }).catch(() => {});
  if (existsSync(STATE)) chmodSync(STATE, 0o600);
  await browser.close();
}
