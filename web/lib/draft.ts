/**
 * A venture before it exists: what the charter builder edits. Shared by the builder (browser) and
 * the server. Freezing turns it into a formation record, whose bytes every founder then signs.
 */
import {
  BLOCKS_PER_MONTH,
  BLOCKS_PER_YEAR,
  type Charter,
  defaultCharter,
  type Entity,
  type FormationBody,
  type Issuance,
  ParseError,
  parseBody,
} from "@cohold/protocol";

export interface DraftVesting {
  cliff_blocks: number;
  duration_blocks: number;
  period_blocks: number;
}

export interface DraftFounder {
  /** Stable within the draft, for invites and React keys. */
  key: string;
  name: string;
  role: string;
  email: string | null;
  person_id: string | null;
  address: string | null;
  shares: number;
  vesting: DraftVesting | null;
}

export interface DraftData {
  name: string;
  tagline: string;
  entity: Entity | null;
  founders: DraftFounder[];
  charter: Charter;
}

export const STANDARD_VESTING: DraftVesting = {
  cliff_blocks: BLOCKS_PER_YEAR,
  duration_blocks: 4 * BLOCKS_PER_YEAR,
  period_blocks: BLOCKS_PER_MONTH,
};

export function newDraft(owner: {
  person_id: string;
  name: string;
  address: string | null;
  /** The host's publication witness, which the charter names by default (D16). */
  witness: string | null;
}): DraftData {
  return {
    name: "",
    tagline: "",
    entity: null,
    founders: [
      {
        key: "f1",
        name: owner.name,
        role: "Founder",
        email: null,
        person_id: owner.person_id,
        address: owner.address,
        shares: 6_000_000,
        vesting: { ...STANDARD_VESTING },
      },
    ],
    charter: defaultCharter(owner.witness),
  };
}

/** The formation record this draft becomes at `height`. Addresses must all be known. */
export function formationFrom(d: DraftData, height: number, nonce: string): FormationBody {
  const founders = d.founders.map((f) => ({
    address: f.address ?? "",
    name: f.name.trim(),
    role: f.role.trim() || "Founder",
  }));
  const issuances: Issuance[] = d.founders
    .filter((f) => f.shares > 0)
    .map((f) => ({
      holder: f.address ?? "",
      name: f.name.trim(),
      class: d.charter.classes[0]?.id ?? "common",
      shares: f.shares,
      vesting: f.vesting
        ? {
            start: height,
            cliff_blocks: f.vesting.cliff_blocks,
            duration_blocks: f.vesting.duration_blocks,
            period_blocks: f.vesting.period_blocks,
            milestones: [],
          }
        : null,
      register_ref: "",
    }));
  return {
    cohold: 1,
    type: "formation",
    name: d.name.trim(),
    nonce,
    height,
    entity: d.entity,
    founders,
    charter: d.charter,
    issuances,
  };
}

/** What stops this draft from being frozen for signing, in plain words. */
export function draftProblems(d: DraftData): string[] {
  const out: string[] = [];
  if (!d.name.trim()) out.push("Give the venture a name.");
  for (const f of d.founders) {
    if (!f.name.trim()) out.push("Every founder needs a name.");
    if (!f.address)
      out.push(
        f.email && !f.person_id
          ? `${f.name || f.email} hasn't accepted their invitation yet.`
          : `${f.name || "A founder"} has no signing key yet.`,
      );
  }
  const addresses = d.founders.map((f) => f.address).filter(Boolean);
  if (new Set(addresses).size !== addresses.length) out.push("Two founders share a key.");
  if (out.length) return [...new Set(out)];
  try {
    parseBody(formationFrom(d, 900_000, "0".repeat(32)));
  } catch (e) {
    out.push(e instanceof ParseError ? e.message : String(e));
  }
  return out;
}
