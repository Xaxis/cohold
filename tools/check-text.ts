/**
 * House style for words people read: no em or en dashes in pages, components or docs. Prose uses
 * colons, commas and full stops instead. Exits 1 and names each line that has one.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOTS = [
  "web/app",
  "web/components",
  "web/lib",
  "web/server",
  "protocol/src",
  "docs",
  "README.md",
];
const SKIP = /node_modules|\.next|research\//;
const bad: string[] = [];

function walk(p: string): void {
  if (SKIP.test(p)) return;
  const st = statSync(p, { throwIfNoEntry: false });
  if (!st) return;
  if (st.isDirectory()) {
    for (const f of readdirSync(p)) walk(join(p, f));
    return;
  }
  if (!/\.(tsx?|md|css)$/.test(p)) return;
  readFileSync(p, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (/[–—]/.test(line)) bad.push(`${p}:${String(i + 1)}: ${line.trim().slice(0, 100)}`);
    });
}

for (const r of ROOTS) walk(r);
if (bad.length) {
  console.error(
    `check-text: ${String(bad.length)} line(s) with an em or en dash:\n${bad.join("\n")}`,
  );
  process.exit(1);
}
console.log("check-text: ok");
