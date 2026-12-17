import { defaultCharter, explain } from "@cohold/protocol";
import type { Metadata } from "next";
import Link from "next/link";
import { RuleGlyph } from "@/components/RuleGlyph";
import { MCP_PATH, MCP_PROMPTS, MCP_TOOLS } from "@/lib/mcp-catalog";
import { env } from "@/server/env";
import { SCOPE_WORDS } from "@/server/mcp/oauth";
import { ventureView } from "@/server/register/store";
import { findVenture } from "@/server/ventures";
import { AgentDesk } from "../_landing/AgentDesk";
import { type AppTab, AppTabs } from "./AppTabs";
import { Copy } from "./Copy";
import "./connect.css";

export const metadata: Metadata = {
  title: "Connect Claude or ChatGPT",
  description:
    "Connect Claude, Claude Code, ChatGPT or any MCP app to your Cohold account in about a minute. It reads your ventures and prepares records; only you can sign them.",
};

const JOIN = "/signin?next=/connect";

/** What to ask first: the first answer proves the connection works. */
function Try() {
  return (
    <div className="cx-try">
      <h3>Then try</h3>
      <ul className="plain">
        <li>
          <span>Who am I on Cohold?</span>
          <small>It worked if it answers with your name and signing key.</small>
        </li>
        <li>
          <span>What&apos;s waiting for my signature?</span>
        </li>
        <li>
          <span>Explain Demo Co. in plain words, and check it against Bitcoin.</span>
        </li>
      </ul>
    </div>
  );
}

/** What a reader needs first, each case on its own line, and the way in for anyone without an account. */
function Before({ children }: { children: React.ReactNode }) {
  return (
    <div className="cx-before">
      <h3>Before you start</h3>
      <ul className="plain">
        {children}
        <li>
          A Cohold account. No account yet? <Link href={JOIN}>Make one</Link>; it takes a minute.
        </li>
      </ul>
    </div>
  );
}

/** The demo venture's own proposal, for the assistant demo; any id if the database is away. */
async function demoProposal(): Promise<{ venture: string; id: string }> {
  const fallback = { venture: "Demo Co.", id: "c0401d".padEnd(64, "0") };
  try {
    const v = await findVenture("demo-co");
    const view = v ? await ventureView(v.id) : undefined;
    if (!v || !view) return fallback;
    const p = view.now.entries.find((e) => e.type === "proposal" && e.status === "applied");
    return { venture: v.name, id: p?.id ?? v.id };
  } catch {
    return fallback;
  }
}

export default async function Connect() {
  const origin = env().PUBLIC_ORIGIN;
  const url = `${origin}${MCP_PATH}`;
  const demo = await demoProposal();
  const charter = defaultCharter();
  const rule = explain(charter).find((s) => s.path === "decisions.general")?.text ?? "";
  const tools = MCP_TOOLS.read.length + MCP_TOOLS.prepare.length;

  const tabs: AppTab[] = [
    {
      id: "claude",
      name: "Claude",
      panel: (
        <div className="cx-grid">
          <Before>
            <li>Every Claude plan can connect it. A Free plan holds one custom connector.</li>
            <li>
              On Team or Enterprise, an owner adds it once under Organization settings, Connectors.
              Each member then clicks Connect.
            </li>
          </Before>
          <ol className="cx-steps">
            <li>
              <a className="btn primary" href="https://claude.ai/customize/connectors">
                Open Claude&apos;s connector settings ↗
              </a>
            </li>
            <li>
              Click <b>+ Add</b>, then <b>Add custom connector</b>.
            </li>
            <li>
              Paste the address above and click <b>Continue</b>. Leave the rest as it is and click{" "}
              <b>Add</b>.
            </li>
            <li>
              Click <b>Connect</b>. Cohold opens: sign in and click <b>Allow</b>.
            </li>
            <li>
              In a chat, turn Cohold on from the <b>+</b> button, under <b>Connectors</b>. It then
              works on the web, in Claude Desktop and in the mobile apps.
            </li>
          </ol>
          <Try />
        </div>
      ),
    },
    {
      id: "claude-code",
      name: "Claude Code",
      ownCopy: true,
      panel: (
        <div className="cx-grid">
          <Before>
            <li>Claude Code, in a terminal.</li>
          </Before>
          <ol className="cx-steps">
            <li>
              Run this in a terminal. Add <code>--scope user</code> to have it in every project.
              <Copy value={`claude mcp add --transport http cohold ${url}`} />
            </li>
            <li>
              Start Claude Code and type <code>/mcp</code>. Pick <b>cohold</b>, choose to
              authenticate, and click <b>Allow</b> on the Cohold page that opens.
            </li>
          </ol>
          <Try />
        </div>
      ),
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      panel: (
        <div className="cx-grid">
          <Before>
            <li>
              ChatGPT Business, Enterprise or Edu, on the web. OpenAI doesn&apos;t offer custom
              servers on every plan; if yours has no <b>Add custom MCP server</b>, use Claude.
            </li>
            <li>In a workspace, an admin or owner adds Cohold once; each person then allows it.</li>
          </Before>
          <ol className="cx-steps">
            <li>
              <a className="btn primary" href="https://chatgpt.com/plugins">
                Open ChatGPT&apos;s plugins ↗
              </a>
            </li>
            <li>
              Select <b>+</b>, then <b>Add custom MCP server</b>.
            </li>
            <li>
              Name it Cohold, paste the address above under <b>Connection</b>, and choose{" "}
              <b>OAuth</b> for authentication.
            </li>
            <li>
              ChatGPT warns about custom servers; that&apos;s expected. Tick{" "}
              <b>I understand and want to continue</b>, then <b>Create as a plugin</b>. Cohold
              opens: sign in and click <b>Allow</b>.
            </li>
            <li>
              In a chat, add Cohold from the <b>+</b> menu. ChatGPT asks you before anything that
              prepares a record; deep research uses Cohold&apos;s read-only search.
            </li>
          </ol>
          <Try />
        </div>
      ),
    },
    {
      id: "other",
      name: "Other apps",
      ownCopy: true,
      panel: (
        <div className="cx-grid">
          <Before>
            <li>
              Any app that speaks MCP over HTTP: give it <code>{url}</code> and it finds
              Cohold&apos;s sign-in by itself.
            </li>
          </Before>
          <ul className="cx-steps cx-alts">
            <li>
              <h3>Cursor</h3>
              Add this to <code>~/.cursor/mcp.json</code>, then sign in when Cursor asks.
              <Copy value={`{ "mcpServers": { "cohold": { "url": "${url}" } } }`} />
            </li>
            <li>
              <h3>VS Code</h3>
              Add this to <code>.vscode/mcp.json</code>, start the server, and sign in when asked.
              <Copy value={`{ "servers": { "cohold": { "type": "http", "url": "${url}" } } }`} />
            </li>
          </ul>
          <Try />
        </div>
      ),
    },
  ];

  return (
    <div className="connect">
      <div className="wrap">
        <header className="page-head">
          <p className="kicker">Assistants</p>
          <h1>Connect Claude or ChatGPT to Cohold</h1>
          <p className="lede">
            It takes about a minute. Your assistant can then read your ventures and prepare records;
            anything that binds you comes back as a link you sign here, with your own key.
          </p>
        </header>

        <AppTabs
          tabs={tabs}
          address={
            <div className="cx-address">
              <p className="cx-address-say">The address to paste</p>
              <Copy value={url} />
            </div>
          }
        />
      </div>

      <section className="section cx-demo" aria-labelledby="sign-title">
        <div className="wrap cx-grid">
          <div className="cx-demo-say">
            <h2 id="sign-title" className="cx-h2">
              What it can do
            </h2>
            <dl className="cx-rows">
              <div>
                <dt>Reads</dt>
                <dd>{SCOPE_WORDS.read}</dd>
              </div>
              <div>
                <dt>Prepares</dt>
                <dd>{SCOPE_WORDS.prepare}</dd>
              </div>
              <div>
                <dt>Never</dt>
                <dd>
                  Signs anything, holds or moves money, or sees your key, which never leaves your
                  device.
                </dd>
              </div>
            </dl>
            <p className="cx-note">
              You choose what it may do when you allow it, and you can disconnect it from your{" "}
              <Link href="/key">key page</Link> at any time; it stops at once.
            </p>
          </div>
          <div className="cx-demo-desk">
            <AgentDesk
              venture={demo.venture}
              rule={rule}
              glyph={<RuleGlyph rule={charter.decisions.general} size={132} />}
              id={demo.id}
            />
          </div>
        </div>
      </section>

      <section className="section cx-dev" aria-labelledby="dev-title">
        <div className="wrap cx-grid">
          <div className="cx-dev-head">
            <h2 id="dev-title" className="cx-h2">
              For developers
            </h2>
            <p className="cx-note">
              Cohold follows the MCP authorization spec, so a client that does finds its way in on
              its own. See what it publishes:
            </p>
            <Copy value={`curl ${origin}/.well-known/oauth-protected-resource/mcp`} />
          </div>
          <div className="cx-dev-body">
            <dl className="cx-rows">
              <div>
                <dt>Endpoint</dt>
                <dd>
                  <code>{url}</code>: Streamable HTTP, stateless JSON answers, MCP up to 2025-11-25.
                </dd>
              </div>
              <div>
                <dt>Sign-in</dt>
                <dd>
                  OAuth 2.1 with PKCE (S256), found from the{" "}
                  <a href="/.well-known/oauth-protected-resource/mcp">resource metadata</a> and the{" "}
                  <a href="/.well-known/oauth-authorization-server">server metadata</a>. Apps
                  register, or name themselves by a client ID metadata document, as Claude and
                  ChatGPT do.
                </dd>
              </div>
              <div>
                <dt>Tokens</dt>
                <dd>
                  An access token lasts an hour. The refresh token rotates on every use; a
                  connection unused for 30 days ends, and none lasts more than 180.
                </dd>
              </div>
            </dl>
            <details className="cx-all">
              <summary>
                All {String(tools)} tools and {String(MCP_PROMPTS.length)} prompts
              </summary>
              <div className="cx-tools">
                {(
                  [
                    ["Reading", MCP_TOOLS.read],
                    ["Preparing", MCP_TOOLS.prepare],
                    ["Prompts", MCP_PROMPTS],
                  ] as const
                ).map(([title, lines]) => (
                  <div key={title}>
                    <h3>{title}</h3>
                    <ul className="plain">
                      {lines.map((t) => (
                        <li key={t.name}>
                          <code>{t.name}</code>
                          <span>{t.does}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          </div>
        </div>
      </section>
    </div>
  );
}
