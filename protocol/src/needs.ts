/**
 * Who has to sign a record before it can take effect, worked out from a venture's current state.
 * The fold enforces the same rules; this is for asking the right people, and for showing who is
 * still missing.
 */
import { registrarGroupFor, type VentureState } from "./fold.ts";
import type { Address, RecordBody } from "./types.ts";

export interface Needs {
  /** Every one of these must sign. */
  all: Address[];
  /** And at least `k` of each group (or anyone at all). */
  groups: { of: Address[] | "anyone"; k: number; label: string }[];
}

export function needsFor(s: VentureState | null, body: RecordBody): Needs {
  if (body.type === "formation") {
    return {
      all: [
        ...new Set([
          ...body.founders.map((f) => f.address),
          ...body.issuances.map((i) => i.holder),
        ]),
      ],
      groups: [],
    };
  }
  if (!s) throw new Error("a register record needs the venture's state");
  const seated = s.seats.filter((x) => x.status === "seated").map((x) => x.address);
  const reg = s.charter.registrar;
  // For a rekey of a seated founder, the registrar is counted among the other seated founders.
  const registrarFor = (rekeyFrom?: string): Needs["groups"][number] => {
    const g = registrarGroupFor(reg, seated, rekeyFrom);
    if (reg.by === "keys") return { ...g, label: "the registrar" };
    const of = g.of.length < seated.length ? "the other seated founders" : "the seated founders";
    const k = reg.threshold === "majority" ? "a majority" : String(g.k);
    return { ...g, label: `the registrar (${k} of ${of})` };
  };
  const registrar = registrarFor();
  switch (body.type) {
    case "issue": {
      const founders = body.authority === "founders" ? seated : [];
      return {
        all: [...new Set([...founders, ...body.issuances.map((i) => i.holder)])],
        groups: [registrar],
      };
    }
    case "proposal": {
      const voters = s.holders.filter((h) => h.votes > 0).map((h) => h.address);
      return {
        all: [],
        groups: [{ of: [...new Set([...voters, ...seated])], k: 1, label: "an owner or founder" }],
      };
    }
    case "resolution":
      return { all: [], groups: [{ of: "anyone", k: 1, label: "anyone" }] };
    case "milestone": {
      const lot = s.lots.find((l) => l.id === body.lot);
      const m = lot?.vesting?.milestones.find((x) => x.id === body.milestone);
      if (m?.resolver.by !== "signature")
        throw new Error("this milestone is not resolved by a signature");
      return { all: [m.resolver.address], groups: [] };
    }
    case "rekey":
      return { all: [body.from, body.to], groups: [registrarFor(body.from)] };
    case "resign":
      return { all: [body.address], groups: [] };
    case "ballot":
      return { all: [body.voter], groups: [] };
    case "update":
      return { all: [], groups: [{ of: seated, k: 1, label: "a seated founder" }] };
    case "checkpoint":
      if (!s.charter.witness) throw new Error("this venture names no witness");
      return { all: [s.charter.witness.address], groups: [] };
  }
}

/** The signers still missing, as addresses (for `all`) and group shortfalls. */
export function missing(
  n: Needs,
  signed: ReadonlySet<Address>,
): { addresses: Address[]; groups: Needs["groups"] } {
  return {
    addresses: n.all.filter((a) => !signed.has(a)),
    groups: n.groups.filter(
      (g) => (g.of === "anyone" ? signed.size : g.of.filter((a) => signed.has(a)).length) < g.k,
    ),
  };
}

/** Whether `address` can usefully sign: it is named, or it counts toward an unmet group. */
export function canSign(n: Needs, signed: ReadonlySet<Address>, address: Address): boolean {
  if (signed.has(address)) return false;
  if (n.all.includes(address)) return true;
  return missing(n, signed).groups.some((g) => g.of === "anyone" || g.of.includes(address));
}
