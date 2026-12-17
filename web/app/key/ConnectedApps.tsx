"use client";

import Link from "next/link";
import { useState } from "react";
import { Seal } from "@/components/Seal";
import { messageOf, post } from "@/lib/api";

export interface WireApp {
  grantId: string;
  name: string;
  host: string;
  scope: string[];
  /** Dates as the server wrote them (UTC), so the page and the browser agree. */
  connected: string;
  used: string | null;
}

const MAY: Record<string, string> = {
  read: "reads",
  prepare: "drafts and prepares",
  owner: "owner tools",
};

/**
 * The apps this person connected over MCP (Claude, ChatGPT and others), each with when it was last
 * used. Disconnecting ends its tokens at once; the app would have to ask again.
 */
export function ConnectedApps({ apps, mcpUrl }: { apps: WireApp[]; mcpUrl: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gone, setGone] = useState<Set<string>>(new Set());

  async function disconnect(grant: string) {
    setBusy(grant);
    setError(null);
    try {
      const r = await post("/api/oauth/disconnect", { grant });
      if (r.ok || r.status === 404) setGone(new Set([...gone, grant]));
      else setError(messageOf(r, "Couldn't disconnect that app."));
    } catch {
      setError("Couldn't reach Cohold. Check your connection.");
    } finally {
      setBusy(null);
    }
  }

  const shown = apps.filter((a) => !gone.has(a.grantId));
  return (
    <section className="card stack" id="apps" aria-labelledby="apps-h">
      <div>
        <p className="kicker" style={{ margin: 0 }}>
          Access
        </p>
        <h2 id="apps-h" style={{ margin: 0 }}>
          Connected apps
        </h2>
      </div>
      {shown.length ? (
        <ul className="plain">
          {shown.map((a) => (
            <li key={a.grantId} className="apps-row">
              <span className="who">
                <Seal hex={a.grantId} size={32} label="APP" mono />
                <span>
                  <strong>{a.name}</strong>
                  <span className="small muted" style={{ display: "block" }}>
                    {a.host} · {a.scope.map((s) => MAY[s] ?? s).join(", ")}
                  </span>
                  <span className="small muted" style={{ display: "block" }}>
                    Connected {a.connected} · {a.used ? `last used ${a.used}` : "not used yet"}
                  </span>
                </span>
              </span>
              <button
                type="button"
                className="btn ghost small"
                disabled={!!busy}
                onClick={() => void disconnect(a.grantId)}
              >
                {busy === a.grantId ? "Disconnecting…" : "Disconnect"}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small muted" style={{ margin: 0 }}>
          None. Connect Claude, ChatGPT or another MCP app to <code className="mono">{mcpUrl}</code>{" "}
          to read your ventures and prepare records from there. It can never sign: you always sign
          here. <Link href="/connect">How to connect</Link>.
        </p>
      )}
      {error ? (
        <p role="alert" className="error" style={{ margin: 0 }}>
          {error}
        </p>
      ) : null}
    </section>
  );
}
