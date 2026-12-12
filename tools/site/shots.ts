// Shots of the site's pages to look at, and what each must pass (tools/site/deploy.sh runs it on
// the live site; run it on a local server before a deploy). The pages come from the site's own
// sitemap, so a new page is checked once it is listed there; --only narrows to a few paths and works
// with no sitemap. Each page must answer 200 (and a missing page 404), and is shot whole at 1440 and
// at 390 px wide, light and dark. At neither width may anything scroll sideways, and at 390 px every
// block keeps a side gutter. No heading may sit on the box it introduces, nor a section heading be
// crammed under the box before it (tools/lib/spacing.ts). axe checks WCAG 2.2 A and AA; a serious
// or critical finding fails, as does anything the Content-Security-Policy refuses, and any
// overflowing scroller with an opaque background, which stalls the capture (tools/lib/scrollers.ts).
// On /signin, a click on "Sign in with orangecheck" must open its window.
//
// A page is captured in segments of SEGMENT px, written <page>-<width>-<scheme>-<n>.png from the
// top (one segment: no -<n>). A single full-page capture wraps under SwiftShader past 8,192 px.
//
//   ~/.claude/claude-core/bin/heavy node tools/site/shots.ts --url URL [--out DIR] [--only /a,/b]
//
// Chromium stays on SwiftShader (CHROMIUM_ARGS). Prints JSON last: each page, its status, its
// width at 390 px and its shots. Exits 1 on any of the failures above.
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";
import { axeViolations, fails } from "../lib/axe.ts";
import { CHROMIUM_ARGS, withoutHotReload } from "../lib/chromium.ts";
import { touchingEdges } from "../lib/gutter.ts";
import { opaqueScrollers } from "../lib/scrollers.ts";
import { crampedBlocks } from "../lib/spacing.ts";

/** Tall enough to read a section, well under the 8,192 px at which a capture wraps. */
const SEGMENT = 4000;

const { values } = parseArgs({
  options: { url: { type: "string" }, out: { type: "string" }, only: { type: "string" } },
});
const root = resolve(import.meta.dirname, "../..");
const out = resolve(values.out ?? join(root, "out/site-shots"));
mkdirSync(out, { recursive: true });
if (values.url === undefined) {
  console.error("usage: node tools/site/shots.ts --url URL [--out DIR] [--only /a,/b]");
  process.exit(2);
}
const base = values.url.replace(/\/$/, "");
const only = values.only?.split(",");

/** Every page the sitemap lists, by path, and one that must be missing. */
async function sitemapPages(): Promise<Array<[string, number]>> {
  if (only) return only.map((p): [string, number] => [p, p === "/no-such-page" ? 404 : 200]);
  const xml = await (await fetch(`${base}/sitemap.xml`)).text();
  const paths = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => {
    const u = new URL(m[1] as string);
    return u.pathname === "" ? "/" : u.pathname;
  });
  if (paths.length === 0) throw new Error(`no pages in ${base}/sitemap.xml`);
  return [...paths.map((p): [string, number] => [p, 200]), ["/no-such-page", 404]];
}
const PAGES = await sitemapPages();
const browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS });
const pages: { path: string; status: number; widthAt390: number; shots: string[] }[] = [];
const problems: string[] = [];
/** Said the moment it is found, so a run stopped part way still reports what it saw. */
function problem(p: string): void {
  problems.push(p);
  console.error(`shots: ${p}`);
}
try {
  for (const [path, want] of PAGES) {
    const name = path === "/" ? "home" : path.slice(1).replace(/\//g, "-");
    const shots: string[] = [];
    let status = 0;
    let widthAt390 = 0;
    for (const [label, width, height] of [
      ["desktop", 1440, 900],
      ["laptop", 1024, 768],
      ["mobile", 390, 844],
    ] as const) {
      for (const scheme of ["light", "dark"] as const) {
        const context = await withoutHotReload(
          await browser.newContext({
            viewport: { width, height },
            colorScheme: scheme,
            deviceScaleFactor: 1,
            reducedMotion: "reduce",
          }),
        );
        const page = await context.newPage();
        // Anything the Content-Security-Policy refused (site/next.config.ts).
        page.on("console", (m) => {
          if (m.type() === "error" && /Content Security Policy/i.test(m.text()))
            problem(`${path} ${label} ${scheme}: ${m.text().slice(0, 300)}`);
        });
        const response = await page.goto(`${base}${path}`, { waitUntil: "networkidle" });
        status = response?.status() ?? 0;
        await page.evaluate(() => document.fonts.ready);
        // At any width the page is no wider than the window.
        const [wide, window_] = await page.evaluate(() => [
          document.documentElement.scrollWidth,
          document.documentElement.clientWidth,
        ]);
        if (width !== 390 && (wide ?? 0) > (window_ ?? width))
          problem(`${path} ${label} ${scheme} scrolls sideways (${wide} px in ${window_})`);
        // Layout is the same in either scheme, so the rhythm is checked once per width.
        if (scheme === "light")
          for (const c of await page.evaluate(crampedBlocks)) problem(`${path} ${label}: ${c}`);
        if (width === 390) {
          widthAt390 = Math.max(
            widthAt390,
            await page.evaluate(() => document.documentElement.scrollWidth),
          );
          const touching = await page.evaluate(touchingEdges);
          if (touching.length > 0)
            problem(`${path} at 390 px has no side gutter for ${touching.join(", ")}`);
        }
        // As a reader sees it after scrolling: every lazy picture loaded, no colour mid-change.
        await page.addStyleTag({
          content:
            "*, *::before, *::after { transition: none !important; animation: none !important; }",
        });
        await page.evaluate(async () => {
          const images = [...document.images];
          for (const img of images) img.loading = "eager";
          await Promise.all(
            images.map((img) =>
              img.complete
                ? null
                : new Promise((done) => {
                    img.onload = done;
                    img.onerror = done;
                  }),
            ),
          );
        });
        for (const v of (await axeViolations(page)).filter(fails))
          problem(`${path} ${label} ${scheme}: axe ${v.id} at ${v.targets.join(", ")}`);
        // An opaque scroller stalls the capture below for minutes; name it and skip this capture.
        const opaque = await page.evaluate(opaqueScrollers);
        if (opaque.length > 0) {
          problem(
            `${path} ${label} ${scheme}: a scroller with an opaque background (${opaque.join(", ")}) stalls the capture; colour its content instead (tools/lib/scrollers.ts)`,
          );
          await context.close();
          continue;
        }
        const tall = await page.evaluate(() => document.documentElement.scrollHeight);
        const parts = Math.ceil(tall / SEGMENT);
        for (let k = 0; k < parts; k++) {
          const y = k * SEGMENT;
          const file = join(out, `${name}-${label}-${scheme}${parts > 1 ? `-${k + 1}` : ""}.png`);
          await page.screenshot({
            path: file,
            fullPage: true,
            clip: { x: 0, y, width, height: Math.min(SEGMENT, tall - y) },
            timeout: 120_000,
          });
          shots.push(file);
        }
        await context.close();
      }
    }
    if (status !== want) problem(`${path} answered ${status}, not ${want}`);
    if (widthAt390 > 390)
      problem(`${path} scrolls sideways at 390 px (it is ${widthAt390} px wide)`);
    pages.push({ path, status, widthAt390, shots });
  }
  // A click on "Sign in with orangecheck" must open its window. Nothing above clicks anything, and
  // a page can render the button fine while a click on it does nothing.
  if (PAGES.some(([path]) => path === "/signin")) {
    const context = await withoutHotReload(await browser.newContext());
    const page = await context.newPage();
    await page.goto(`${base}/signin`, { waitUntil: "networkidle" });
    const button = page.getByRole("button", { name: "Sign in with orangecheck" });
    if ((await button.count()) > 0) {
      const opened = page.waitForEvent("popup", { timeout: 10_000 }).catch(() => null);
      await button.click();
      const popup = await opened;
      if (!popup) problem("/signin: clicking Sign in with orangecheck opened no window");
      else await popup.close();
    }
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify({ ok: problems.length === 0, base, out, pages }));
process.exit(problems.length === 0 ? 0 : 1);
