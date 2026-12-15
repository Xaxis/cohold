/**
 * Cohold's prices, in one place: the pricing page, the landing and anything that quotes a price read
 * them from here. Flat per venture: never per owner, never a share of money raised or traded (a fee
 * tied to amounts is the mark of a broker or funding portal; docs/research/LANDSCAPE.md, section E).
 */

/** Everything is free for everyone until the pilot ends. */
export const PILOT_ENDS = "June 30, 2027";

/** A venture with up to this many owners stays on Open, free. */
export const OPEN_OWNERS = 25;

export const REGISTER_YEAR = 990;
export const REGISTER_MONTH = 99;

export const STUDIO_YEAR = 4_900;
export const STUDIO_VENTURES = 10;
export const STUDIO_EXTRA = 490;

export type Plan = "open" | "register";

/** The plan a venture needs after the pilot: only its owners count, never what it raised. */
export const planFor = (owners: number): Plan => (owners <= OPEN_OWNERS ? "open" : "register");

/** What a venture pays a year after the pilot. */
export const yearlyFor = (owners: number): number =>
  planFor(owners) === "open" ? 0 : REGISTER_YEAR;

export const usd = (n: number) =>
  `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 10 ? 2 : 0 })}`;
