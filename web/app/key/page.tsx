import type { Metadata } from "next";
import { isFresh } from "@/server/auth/sessions";
import { requireViewer } from "@/server/auth/viewer";
import { pg } from "@/server/db";
import { connectEnabled, ocEnabled } from "@/server/env";
import { KeySetup } from "./KeySetup";
import { OcIdentity } from "./OcIdentity";

export const metadata: Metadata = { title: "Your key" };

export default async function KeyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const v = await requireViewer("/key");
  const sp = await searchParams;
  const keys = await pg()<{ address: string; kind: string; label: string }[]>`
    select address, kind, label from cohold.keys where person_id = ${v.personId} order by created_at`;
  const next = sp.next && /^\/(?!\/)/.test(sp.next) ? sp.next : null;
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
    </div>
  );
}
