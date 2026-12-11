/**
 * A venture's badge, as a standalone SVG anyone can put on their own site: the venture's seal,
 * its name, and what the register says now (owners, the block it formed at). It links nowhere by
 * itself; the embed snippet wraps it in a link to the venture's page, where anyone can check it.
 * Plain strings, no React: it is served as an image, outside any page's styles.
 */
import { sealGeometry } from "./seal.ts";

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

export interface BadgeFacts {
  id: string;
  name: string;
  owners: number;
  formed: number;
  theme: "light" | "dark";
}

const THEMES = {
  light: { paper: "#faf7ef", ink: "#0d1524", soft: "#5a6372", engrave: "#1d5a51", rule: "#d9d2c0" },
  dark: { paper: "#0f1623", ink: "#eee7d5", soft: "#918c80", engrave: "#cda95f", rule: "#2d394d" },
};

export function badgeSvg(f: BadgeFacts): string {
  const t = THEMES[f.theme];
  const g = sealGeometry(f.id, 0.7, false);
  const unit = (200 / 64) * 1.2;
  const bands = g.bands
    .map((b, i) => {
      const copies = Array.from({ length: b.copies }, (_, k) =>
        k
          ? `<use href="#b${String(i)}" transform="rotate(${(k * b.turn).toFixed(3)})"/>`
          : `<use href="#b${String(i)}"/>`,
      ).join("");
      return `<g stroke-width="${(b.width * unit).toFixed(3)}" opacity="${String(b.opacity)}">${copies}</g>`;
    })
    .join("");
  const defs = g.bands.map((b, i) => `<path id="b${String(i)}" d="${b.d}"/>`).join("");
  const rules = g.rules
    .map(
      (r) => `<circle r="${String(r)}" stroke-width="${(0.6 * unit).toFixed(3)}" opacity="0.5"/>`,
    )
    .join("");
  const name = f.name.length > 26 ? `${f.name.slice(0, 25)}…` : f.name;
  const line = `${String(f.owners)} owner${f.owners === 1 ? "" : "s"} · formed at block ${f.formed.toLocaleString("en-US")}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="84" viewBox="0 0 320 84" role="img" aria-label="${esc(`${f.name}: a register on Cohold, ${line}`)}">
<title>${esc(`${f.name} on Cohold: ${line}`)}</title>
<rect x="0.5" y="0.5" width="319" height="83" rx="10" fill="${t.paper}" stroke="${t.rule}"/>
<svg x="10" y="10" width="64" height="64" viewBox="-100 -100 200 200"><defs>${defs}</defs><g transform="rotate(${String(g.mark)})" fill="none" stroke="${t.engrave}">${bands}${rules}<circle r="4" fill="${t.engrave}" stroke="none"/></g></svg>
<text x="86" y="27" font-family="Georgia, 'Times New Roman', serif" font-size="9" letter-spacing="1.6" fill="${t.soft}">THE REGISTER OF</text>
<text x="86" y="49" font-family="Georgia, 'Times New Roman', serif" font-size="19" fill="${t.ink}">${esc(name)}</text>
<text x="86" y="68" font-family="ui-sans-serif, system-ui, sans-serif" font-size="10.5" fill="${t.soft}">${esc(line)}</text>
<text x="310" y="27" text-anchor="end" font-family="ui-sans-serif, system-ui, sans-serif" font-size="9" font-weight="700" letter-spacing="1.2" fill="${t.engrave}">COHOLD</text>
</svg>`;
}
