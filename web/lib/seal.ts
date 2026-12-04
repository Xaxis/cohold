/**
 * A venture's seal: a guilloché rosette, the engraving on share certificates and banknotes, drawn
 * from a hash. The same hash always draws the same seal and a different one draws a visibly
 * different seal, so two seals side by side are a check anyone can make by eye: the seal a browser
 * draws from the state root it rebuilt either matches the one Cohold drew or it doesn't.
 *
 * Each band is one closed curve drawn several times, each copy turned a little further, which is how
 * an engraving lathe cuts a guilloché. Every number below comes from the hash's bytes. Pure: no
 * DOM, no randomness, so the server and every browser draw the same paths.
 */

export interface SealBand {
  /** The curve, in a 200 × 200 box centred on 0,0. */
  d: string;
  /** How many turned copies to draw, and the turn between two of them, in degrees. */
  copies: number;
  turn: number;
  /** Stroke width in px at any size, and how strong this band is drawn. */
  width: number;
  opacity: number;
}

export interface SealGeometry {
  bands: SealBand[];
  /** Hairline circles between bands. */
  rules: number[];
  /** The circle the micro-printed text runs along. */
  text: number;
  /** The angle of the engraving's start mark, so equal-looking seals still differ visibly. */
  mark: number;
}

/** 32 bytes from a hex string; shorter or odd input is stretched by a simple mix, never padded. */
export function sealBytes(hex: string): number[] {
  const clean = hex.toLowerCase().replace(/[^0-9a-f]/g, "");
  if (clean.length >= 64)
    return Array.from({ length: 32 }, (_, i) => Number.parseInt(clean.slice(2 * i, 2 * i + 2), 16));
  // FNV-1a over the text, stepped for each byte: only for names and the like, never a record id.
  const out: number[] = [];
  let h = 0x811c9dc5;
  for (let i = 0; i < 32; i++) {
    for (const c of `${hex}:${String(i)}`) {
      h ^= c.charCodeAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    out.push(h & 0xff);
  }
  return out;
}

const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

/** A closed polar curve r(θ), sampled evenly. */
function polar(r: (t: number) => number, samples: number): string {
  let d = "";
  for (let i = 0; i < samples; i++) {
    const t = (i / samples) * 2 * Math.PI;
    const rr = r(t);
    d += `${i === 0 ? "M" : "L"}${f1(rr * Math.cos(t))} ${f1(rr * Math.sin(t))}`;
  }
  return `${d}Z`;
}

/**
 * The seal for a hash. `detail` scales the sampling: 1 for a seal a few hundred px across, less
 * for small ones, more for a hero. `simple` keeps only the centre and one band, for seals under
 * about 64 px where fine lines would fill in.
 */
export function sealGeometry(hex: string, detail = 1, simple = false): SealGeometry {
  const b = sealBytes(hex);
  const pick = (i: number, lo: number, hi: number) => lo + ((b[i] ?? 0) % (hi - lo + 1));
  const frac = (i: number) => (b[i] ?? 0) / 255;
  const n = (base: number) => Math.max(120, Math.round(base * detail));

  // Outer braid: a fine wave around the rim, its copies spread across one lobe.
  const k1 = pick(0, 24, 46);
  const c1 = pick(1, 4, 7);
  const a1 = 2.8 + frac(2) * 3.4;
  const outer: SealBand = {
    d: polar((t) => 82.5 + a1 * Math.sin(k1 * t), n(k1 * 18)),
    copies: c1,
    turn: 360 / k1 / c1,
    width: 0.55,
    opacity: 0.9,
  };

  // Middle rosette, in one of three cuts: waves beating against each other so the band swells and
  // narrows, deep petals that cross into a mesh, or a wave carrying a faster ripple.
  const k2 = pick(3, 6, 14);
  const c2 = pick(5, 6, 14);
  const r2 = 56 + frac(6) * 6;
  const a2 = 7 + frac(4) * 6;
  const m2 = pick(14, 2, 4);
  const cut = (b[15] ?? 0) % 3;
  const middle: SealBand = {
    d: polar(
      cut === 0
        ? (t) => r2 + a2 * Math.sin(k2 * t) * (0.6 + 0.4 * Math.cos(m2 * k2 * t))
        : cut === 1
          ? (t) => r2 + (a2 + 4) * Math.sin(k2 * t)
          : (t) => r2 + a2 * Math.sin(k2 * t) + 2.2 * Math.sin(3 * m2 * k2 * t),
      n(k2 * (cut === 2 ? 70 : 40)),
    ),
    copies: cut === 1 ? Math.max(4, c2 - 6) : c2,
    turn: 360 / k2 / (cut === 1 ? Math.max(4, c2 - 6) : c2),
    width: 0.5,
    opacity: 0.85,
  };

  // Inner lattice: a tight wave between the rosette and the centre.
  const k3 = pick(7, 12, 26);
  const c3 = pick(8, 3, 6);
  const r3 = 39 + frac(16) * 3;
  const a3 = 1.8 + frac(17) * 2.4;
  const inner: SealBand = {
    d: polar((t) => r3 + a3 * Math.sin(k3 * t), n(k3 * 14)),
    copies: c3,
    turn: 360 / k3 / c3,
    width: 0.5,
    opacity: 0.7,
  };

  // Centre: petals from a wave around a small radius, turned into a flower.
  const k4 = pick(9, 4, 11);
  const c4 = pick(10, 5, 11);
  const r4 = 12 + frac(11) * 8;
  const a4 = 10 + frac(12) * 8;
  const centre: SealBand = {
    d: polar((t) => r4 + a4 * Math.sin(k4 * t), n(k4 * 36)),
    copies: c4,
    turn: 360 / k4 / c4,
    width: 0.6,
    opacity: 1,
  };

  const mark = Math.round(frac(13) * 360);
  if (simple)
    return {
      bands: [
        { ...outer, copies: 3, width: 0.9 },
        { ...centre, copies: 4, width: 1 },
      ],
      rules: [92],
      text: 0,
      mark,
    };
  const between = (r2 + a2 + 4 + 82.5 - a1) / 2;
  return {
    bands: [outer, middle, inner, centre],
    rules: [between, r3 + a3 + 2.5, 88.6, 96.5],
    text: 92.4,
    mark,
  };
}
