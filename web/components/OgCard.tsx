/**
 * The picture a shared link shows (1200×630): Cohold's register look, in the page's own type, with a
 * seal drawn from a hash. Server only: it reads the fonts from web/assets/og and renders the seal
 * to an SVG it embeds as an image.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { sealGeometry } from "@/lib/seal";
import { MARK_PETALS } from "./Mark";

export const OG_SIZE = { width: 1200, height: 630 };

const INK = "#0c0c10";
const INK_3 = "#676772";
const BLUE = "#17389a";
const AMBER = "#a35600";
const RULE = "#e6e6e2";
/** The owners' colours, in order (globals.css .o0 to .o5, light). */
const OWNERS = ["#00836b", "#7a45d6", "#b04a1a", "#0086a8", "#c4326e", "#6a7a00"];

export async function ogFonts() {
  const at = (f: string) => readFile(join(process.cwd(), "assets/og", f));
  const [bold, medium, mono] = await Promise.all([
    at("SchibstedGrotesk-Bold.woff"),
    at("SchibstedGrotesk-Medium.woff"),
    at("IBMPlexMono-Medium.woff"),
  ]);
  return [
    { name: "Schibsted", data: bold, weight: 700 as const, style: "normal" as const },
    { name: "Schibsted", data: medium, weight: 500 as const, style: "normal" as const },
    { name: "Plex Mono", data: mono, weight: 500 as const, style: "normal" as const },
  ];
}

/**
 * A seal as an image the renderer can draw: the same geometry Seal.tsx draws (lib/seal.ts), in one
 * ink, written out as SVG with each band's copies spelled out (the renderer has no CSS variables).
 */
function sealImage(hex: string, size: number): string {
  const g = sealGeometry(hex, 0.8);
  const unit = (200 / size) * 1.35;
  const bands = g.bands
    .map((b) =>
      Array.from(
        { length: b.copies },
        (_, k) =>
          `<path d="${b.d}" transform="rotate(${(k * b.turn).toFixed(3)})" stroke-width="${(b.width * unit).toFixed(3)}" opacity="${String(b.opacity)}"/>`,
      ).join(""),
    )
    .join("");
  const rules = g.rules
    .map(
      (r) => `<circle r="${String(r)}" stroke-width="${(0.6 * unit).toFixed(3)}" opacity="0.5"/>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(size)}" height="${String(size)}" viewBox="-100 -100 200 200"><g transform="rotate(${String(g.mark)})" fill="none" stroke="${BLUE}">${bands}${rules}<circle r="2.4" fill="${BLUE}" stroke="none"/></g></svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

export function OgCard({
  kicker,
  title,
  sub,
  hex,
  owners,
  foot,
}: {
  kicker: string;
  title: string;
  sub?: string | null;
  /** The hash the seal is drawn from. */
  hex: string;
  owners?: { name: string; share: number }[];
  /** Bottom right, in amber: a block height, say. */
  foot?: string;
}) {
  const total = owners?.reduce((n, o) => n + o.share, 0) ?? 0;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: "#ffffff",
        color: INK,
        fontFamily: "Schibsted",
        padding: "56px 64px",
        position: "relative",
      }}
    >
      {/* biome-ignore lint/performance/noImgElement: the image renderer draws only plain img */}
      <img
        alt=""
        src={sealImage(hex, 520)}
        width={520}
        height={520}
        style={{ position: "absolute", right: -40, top: 55 }}
      />
      <div style={{ display: "flex", flexDirection: "column", width: 720, height: "100%" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontSize: 34,
            fontWeight: 700,
            letterSpacing: "-0.03em",
          }}
        >
          <svg
            width="36"
            height="36"
            viewBox="-16 -16 32 32"
            fill="none"
            stroke={INK}
            aria-hidden="true"
          >
            <circle r="14" strokeWidth="2" />
            {MARK_PETALS.map((d) => (
              <path key={d} d={d} strokeWidth="1.6" strokeLinejoin="round" />
            ))}
          </svg>
          Cohold
        </div>
        <div
          style={{
            marginTop: 64,
            fontFamily: "Plex Mono",
            fontSize: 22,
            color: INK_3,
            textTransform: "uppercase",
          }}
        >
          {kicker}
        </div>
        <div
          style={{
            marginTop: 14,
            fontSize: title.length > 26 ? 64 : 96,
            fontWeight: 700,
            letterSpacing: "-0.05em",
            lineHeight: 0.95,
          }}
        >
          {title}
        </div>
        {sub ? (
          <div
            style={{
              marginTop: 22,
              fontSize: 30,
              fontWeight: 500,
              color: "#3d3d46",
              maxWidth: 640,
            }}
          >
            {sub}
          </div>
        ) : null}
        <div style={{ flex: 1, display: "flex" }} />
        {owners && total > 0 ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", gap: 3, height: 16 }}>
              {owners.map((o, i) => (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: owners are drawn in a fixed order
                  key={i}
                  style={{
                    width: `${String((o.share / total) * 100)}%`,
                    background: OWNERS[i % OWNERS.length],
                  }}
                />
              ))}
            </div>
            <div style={{ display: "flex", gap: 28, fontSize: 24, fontWeight: 500 }}>
              {owners.slice(0, 3).map((o, i) => (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: owners are drawn in a fixed order
                  key={i}
                  style={{ display: "flex", alignItems: "center", gap: 10 }}
                >
                  <div style={{ width: 14, height: 14, background: OWNERS[i % OWNERS.length] }} />
                  {o.name} {Math.round((o.share / total) * 100)}%
                </div>
              ))}
            </div>
          </div>
        ) : null}
        <div
          style={{
            marginTop: 26,
            paddingTop: 18,
            borderTop: `2px solid ${INK}`,
            display: "flex",
            justifyContent: "space-between",
            fontFamily: "Plex Mono",
            fontSize: 22,
            color: INK_3,
            width: 1072,
          }}
        >
          <span>cohold.space</span>
          {foot ? <span style={{ color: AMBER }}>{foot}</span> : null}
        </div>
      </div>
      <div
        style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 1, background: RULE }}
      />
    </div>
  );
}
