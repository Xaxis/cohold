/**
 * A venture's seal: a guilloché rosette, the engraving on share certificates and banknotes, drawn
 * from a hash. The same hash always draws the same seal and a different one draws a visibly
 * different seal, so two seals side by side are a check anyone can make by eye: the seal a browser
 * draws from the state root it rebuilt either matches the one Cohold drew or it doesn't.
 *
 * Each band is one closed curve drawn several times, each copy turned a little further, which is how
 * an engraving lathe cuts a guilloché. The rosette's copies cross one another into the woven mesh a
 * banknote's portrait sits in. Every number below comes from the hash's bytes. Pure: no DOM, no
 * randomness, so the server and every browser draw the same paths.
 */

export interface SealBand {
  /** The curve, in a 200 × 200 box centred on 0,0. */
  d: string;
  /** How many turned copies to draw, and the turn between two of them, in degrees. */
  copies: number;
  turn: number;
  /** Stroke width relative to the seal's weight, and how strong this band is drawn. */
  width: number;
  opacity: number;
}

export interface SealGeometry {
  bands: SealBand[];
  /** Hairline circles between bands. */
  rules: number[];
  /** The circle the micro-printed text runs along; 0 for none. */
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
 * for small ones. `simple` keeps only the rosette and the centre, for seals under about 72 px where
 * fine lines would fill in.
 */
export function sealGeometry(hex: string, detail = 1, simple = false): SealGeometry {
  const b = sealBytes(hex);
  const pick = (i: number, lo: number, hi: number) => lo + ((b[i] ?? 0) % (hi - lo + 1));
  const frac = (i: number) => (b[i] ?? 0) / 255;
  const n = (base: number) => Math.max(120, Math.round(base * detail));

  // The rim: a fine rope just inside the micro-printed ring, its copies spread across one lobe.
  const k1 = pick(0, 28, 48);
  const c1 = pick(1, 3, 5);
  const a1 = 2.2 + frac(2) * 2.2;
  const rim: SealBand = {
    d: polar((t) => 83 + a1 * Math.sin(k1 * t), n(k1 * 16)),
    copies: c1,
    turn: 360 / k1 / c1,
    width: 0.55,
    opacity: 0.85,
  };

  // The rosette, the seal's face: deep petals reaching from near the centre to the rim, turned
  // until they weave. Four cuts: plain petals, petals that swell and narrow, petals carrying a
  // ripple, and squared petals.
  const k2 = pick(3, 5, 11);
  // Enough turned copies to weave, few enough that the mesh stays open: 40 to 72 petals in all.
  const c2 = Math.max(4, Math.round(pick(5, 40, 72) / k2));
  const outer = 74;
  const inner = 20 + frac(6) * 14;
  const mid = (outer + inner) / 2;
  const amp = (outer - inner) / 2;
  // Every cut repeats k2 times around, so the turned copies spread it evenly.
  const m2 = pick(14, 2, 4);
  const cut = (b[15] ?? 0) % 4;
  const shape: (t: number) => number =
    cut === 0
      ? (t) => Math.sin(k2 * t)
      : cut === 1
        ? (t) => Math.sin(k2 * t) * (0.8 + 0.2 * Math.cos(2 * k2 * t))
        : cut === 2
          ? (t) => 0.9 * Math.sin(k2 * t) + 0.1 * Math.sin(2 * m2 * k2 * t + 1)
          : (t) => {
              const s = Math.sin(k2 * t);
              return 0.8 * s + 0.2 * s * s * s;
            };
  const rosette: SealBand = {
    d: polar((t) => mid + amp * shape(t), n(k2 * (cut === 2 ? 90 : 48))),
    copies: c2,
    turn: 360 / k2 / c2,
    width: 0.42,
    opacity: 0.95,
  };

  // A lattice where the rosette meets the rim: a tight wave, lightly drawn.
  const k3 = pick(7, 18, 34);
  const c3 = pick(8, 2, 4);
  const a3 = 1.6 + frac(17) * 2;
  const lattice: SealBand = {
    d: polar((t) => 77.5 + a3 * Math.sin(k3 * t), n(k3 * 12)),
    copies: c3,
    turn: 360 / k3 / c3,
    width: 0.4,
    opacity: 0.6,
  };

  // The centre: a small flower inside the rosette's open heart.
  const k4 = pick(9, 5, 12);
  const c4 = pick(10, 2, 5);
  const r4 = inner * 0.5;
  const a4 = inner * 0.36;
  const centre: SealBand = {
    d: polar((t) => r4 + a4 * Math.sin(k4 * t), n(k4 * 30)),
    copies: c4,
    turn: 360 / k4 / c4,
    width: 0.5,
    opacity: 1,
  };

  const mark = Math.round(frac(13) * 360);
  if (simple)
    return {
      bands: [
        { ...rosette, copies: 3, turn: 360 / k2 / 3, width: 0.9 },
        { ...centre, copies: 2, turn: 360 / k4 / 2, width: 0.9 },
      ],
      rules: [90],
      text: 0,
      mark,
    };
  return {
    bands: [rim, lattice, rosette, centre],
    rules: [inner - 2.5, 88.6, 96.5],
    text: 92.4,
    mark,
  };
}
