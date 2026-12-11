import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Seal } from "@/components/Seal";
import { isFresh } from "@/server/auth/sessions";
import { getViewer } from "@/server/auth/viewer";
import { env } from "@/server/env";
import {
  authorizePath,
  checkAuthorize,
  type Params,
  SCOPE_WORDS,
  type Scope,
} from "@/server/mcp/oauth";
import { isOwner } from "@/server/mcp/owner";
import { findClient, hostOf } from "@/server/mcp/store";
import { Consent } from "./Consent";

export const metadata: Metadata = { title: "Connect an app", robots: { index: false } };

/**
 * OAuth's authorization step: a person decides whether an app (Claude, ChatGPT, any MCP client)
 * may use their account. Nothing is decided here; the answer goes through /api/oauth/consent,
 * which checks the same request again.
 */
export default async function AuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params: Params = Object.fromEntries(
    Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  );
  const origin = env().PUBLIC_ORIGIN;
  const client = await findClient(params.client_id);
  const checked = checkAuthorize(params, client, origin);
  if (!checked.ok) {
    // Never an automatic redirect before consent: anyone can register an app, so an error that
    // bounced the browser on would make this page an open redirect. The person chooses to go back.
    return (
      <div className="narrow stack">
        <p className="kicker">Connect an app</p>
        <h1>This connection can&apos;t go ahead</h1>
        <p className="note danger" role="alert">
          {checked.message}
        </p>
        {checked.redirect ? (
          <p>
            <a className="btn" href={checked.redirect} rel="noreferrer">
              Return to {hostOf(checked.redirect)}
            </a>
          </p>
        ) : null}
      </div>
    );
  }
  const here = authorizePath(params);
  const viewer = await getViewer();
  if (!viewer || !client) redirect(`/signin?next=${encodeURIComponent(here)}`);
  const req = checked.req;
  const host = hostOf(req.redirectUri);
  const local = new URL(req.redirectUri).protocol === "http:";
  const offerOwner = req.scope.includes("owner") && isOwner(viewer);
  const plain = req.scope.filter((s) => s !== "owner");
  const scopes: { scope: Scope; words: string }[] = plain.map((s) => ({
    scope: s,
    words: SCOPE_WORDS[s],
  }));

  return (
    <div className="door">
      <div className="aside">
        <div className="ceremony" aria-hidden="true">
          <span className="cer-step">
            <Seal hex={client.id} size={40} label="APP" mono />
            <small>{client.name}</small>
          </span>
          <span className="cer-arrow" />
          <span className="cer-step">
            <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
              <path d="M13 6h16l8 8v28H13z" />
              <path d="M29 6v8h8M18 22h14M18 28h14M18 34h9" />
            </svg>
            <small>prepares a record</small>
          </span>
          <span className="cer-arrow" />
          <span className="cer-step">
            <Seal hex={viewer.personId} size={44} />
            <small>you sign it here</small>
          </span>
        </div>
        <p className="kicker" style={{ margin: 0 }}>
          Connect an app
        </p>
        <h2 style={{ fontSize: "clamp(1.8rem, 3.2vw, 2.6rem)", margin: 0 }}>
          It can read and prepare. <em>Only you can sign.</em>
        </h2>
        <p className="lede" style={{ fontSize: "1.1rem", margin: 0 }}>
          An app you connect works through your account the way you would on this site. Anything
          that needs your signature comes back to you as a link here, where you read it and sign
          with your own key. Your key never leaves your device, so no app can sign for you.
        </p>
      </div>
      <Consent
        params={params}
        here={here}
        fresh={isFresh(viewer.session)}
        app={client.name}
        host={host}
        local={local}
        who={viewer.name || viewer.email || "you"}
        scopes={scopes}
        owner={offerOwner ? SCOPE_WORDS.owner : null}
      />
    </div>
  );
}
