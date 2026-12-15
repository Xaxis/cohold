import type { Metadata } from "next";
import Link from "next/link";
import { stamp } from "@/components/format";
import { actionFamilies, activity } from "@/server/admin";
import { requireOwner } from "@/server/owner";
import { Describe } from "../Describe";

export const metadata: Metadata = { title: "Activity" };
export const dynamic = "force-dynamic";

export default async function AdminActivity({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  // Every page checks for itself: a layout's check alone still streams the page to anyone.
  await requireOwner();
  const sp = await searchParams;
  const family = /^[a-z_]{1,20}$/.test(sp.family ?? "") ? (sp.family as string) : "";
  const actor = (sp.actor ?? "").trim().slice(0, 120);
  const before = /^\d{1,15}$/.test(sp.before ?? "") ? Number(sp.before) : 0;
  const [rows, families] = await Promise.all([
    activity({
      action: family ? `${family}.` : undefined,
      actor: actor || undefined,
      before,
      limit: 80,
    }),
    actionFamilies(),
  ]);
  const qs = (o: Record<string, string>) =>
    `/admin/activity?${new URLSearchParams({
      ...(family ? { family } : {}),
      ...(actor ? { actor } : {}),
      ...o,
    }).toString()}`;
  const last = rows.at(-1);
  return (
    <div className="adm-page">
      <header className="adm-head">
        <div>
          <p className="kicker">Activity</p>
          <h1>Everything that happened</h1>
        </div>
      </header>
      <form className="adm-search" action="/admin/activity">
        <label htmlFor="actor" className="sr-only">
          Who
        </label>
        <input id="actor" name="actor" defaultValue={actor} placeholder="Person id, email or did" />
        {family ? <input type="hidden" name="family" value={family} /> : null}
        <button type="submit" className="btn">
          Filter
        </button>
      </form>
      <nav className="chips" aria-label="Kind">
        <Link
          href={`/admin/activity${actor ? `?actor=${encodeURIComponent(actor)}` : ""}`}
          aria-current={family ? undefined : "true"}
        >
          All
        </Link>
        {families.map((f) => (
          <Link
            key={f.family}
            href={`/admin/activity?${new URLSearchParams({ family: f.family, ...(actor ? { actor } : {}) }).toString()}`}
            aria-current={family === f.family ? "true" : undefined}
          >
            {f.family} <span className="muted">{f.n}</span>
          </Link>
        ))}
      </nav>
      <ol className="feed big">
        {rows.map((a) => (
          <li key={a.id}>
            <time dateTime={a.at}>{stamp(a.at)}</time>
            <Describe row={a} />
          </li>
        ))}
      </ol>
      {rows.length === 80 && last ? (
        <p>
          <Link className="btn ghost" href={qs({ before: String(last.id) })}>
            Older
          </Link>
        </p>
      ) : (
        <p className="small muted">That's the beginning of the log.</p>
      )}
    </div>
  );
}
