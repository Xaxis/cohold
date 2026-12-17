/**
 * What Cohold's MCP server offers, as /connect lists it. The server registers these exact tools by
 * scope (web/server/mcp/tools.ts); the MCP smoke checks the owner's tools/list against this list,
 * so the page can't drift from the server.
 */

export const MCP_PATH = "/mcp";

export interface ToolLine {
  name: string;
  does: string;
}

export const MCP_TOOLS: Record<"read" | "prepare" | "owner", ToolLine[]> = {
  read: [
    { name: "search", does: "Ventures, your drafts and records, by words or id" },
    { name: "fetch", does: "Everything about one search result" },
    { name: "search_ventures", does: "The public directory" },
    { name: "get_venture", does: "Owners, seats, votes and rules, folded now" },
    { name: "list_records", does: "A venture's signed records" },
    { name: "get_record", does: "One record, its signatures and anchors" },
    { name: "get_vote", does: "A vote, its rule, ballots and your weight" },
    { name: "venture_clock", does: "Vesting, terms and deadlines coming up" },
    { name: "verify_venture", does: "Re-checks a venture against Bitcoin" },
    { name: "whoami", does: "Your account and this connection" },
    { name: "my_ventures", does: "Where your keys hold shares or seats" },
    { name: "my_drafts", does: "Charters you are drafting or in" },
    { name: "get_draft", does: "A draft, what blocks it, its findings" },
    { name: "my_pending_signatures", does: "What waits for your key" },
  ],
  prepare: [
    { name: "create_draft", does: "Starts a charter" },
    { name: "edit_draft", does: "Founders, shares, vesting, rules" },
    { name: "invite_cofounder", does: "Emails a co-founder their invitation" },
    { name: "prepare_charter_signing", does: "Freezes a draft for signing" },
    { name: "prepare_proposal", does: "Opens a vote" },
    { name: "prepare_ballot", does: "Your yes or no, ready to sign" },
    { name: "prepare_result", does: "Records how a vote ended" },
    { name: "prepare_issue", does: "New shares after a passed vote" },
    { name: "prepare_update", does: "The founders' update to owners" },
    { name: "prepare_key_change", does: "Moves a holding to a new key" },
    { name: "prepare_resignation", does: "Steps down from a founder seat" },
  ],
  owner: [
    { name: "owner_overview", does: "Counts for the whole site" },
    { name: "owner_find_person", does: "Finds an account" },
    { name: "owner_sign_out_person", does: "Links to the desk to end a session" },
  ],
};

export const MCP_PROMPTS: ToolLine[] = [
  { name: "whats_waiting_for_me", does: "Everything that needs your signature or vote" },
  { name: "explain_venture", does: "A venture in plain words, checked independently" },
  { name: "start_a_venture", does: "Drafts a charter with you, question by question" },
];
