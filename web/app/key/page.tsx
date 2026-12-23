import type { Metadata } from "next";
import { safeNext } from "@/lib/next";
import { footprint } from "@/server/auth/forget";
import { isFresh } from "@/server/auth/sessions";
import { requireViewer } from "@/server/auth/viewer";
import { pg } from "@/server/db";
import { connectEnabled, env, ocEnabled } from "@/server/env";
import { connectedApps } from "@/server/mcp/store";
import { venturesOf } from "@/server/ventures";
import { ConnectedApps } from "./ConnectedApps";
import { DeleteAccount } from "./DeleteAccount";
import { KeySetup } from "./KeySetup";
import { OcIdentity } from "./OcIdentity";

export const metadata: Metadata = { title: "Your key" };

export default async function KeyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const sp = await searchParams;
  // Where the person was going (an invitation, a record to sign): kept through a sign-in.
  const next = sp.next && safeNext(sp.next) === sp.next ? sp.next : null;
  const here = next ? `/key?next=${encodeURIComponent(next)}` : "/key";
  const v = await requireViewer(here);
  const keys = await pg()<{ address: string; kind: string; label: string }[]>`
    select address, kind, label from cohold.keys where person_id = ${v.personId} order by created_at`;
  const day = (d: Date) =>
    d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  const apps = (await connectedApps(v.personId)).map((a) => ({
    grantId: a.grantId,
    name: a.name,
    host: a.host,
    scope: a.scope,
    connected: day(a.createdAt),
    used: a.usedAt ? day(a.usedAt) : null,
  }));
  const [ventures, left] = await Promise.all([venturesOf(v.addresses), footprint(v.personId)]);
  return (
    <div className="narrow stack">
      {sp.welcome ? (
        <div>
          <p className="kicker">Welcome to Cohold</p>
          <h1>Two things before you start</h1>
        </div>
      ) : (
        <h1>Your name and keys</h1>
      )}
      <KeySetup
        name={v.name}
        email={v.email}
        keys={keys}
        next={next ?? (sp.welcome ? "/home" : null)}
        here={here}
        fresh={isFresh(v.session)}
      />
      <OcIdentity
        oc={ocEnabled()}
        connect={connectEnabled()}
        didOc={v.didOc}
        didConnect={v.didConnect}
        fresh={isFresh(v.session)}
        otherWayIn={!!v.email || keys.length > 0}
      />
      <ConnectedApps apps={apps} mcpUrl={`${env().PUBLIC_ORIGIN}/mcp`} />
      <DeleteAccount
        ventures={ventures.map((x) => ({ name: x.name, slug: x.slug }))}
        drafts={left.drafts}
        pending={left.pending}
        fresh={isFresh(v.session)}
      />
    </div>
  );
}
