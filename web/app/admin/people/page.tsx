import type { Metadata } from "next";
import Link from "next/link";
import { Seal } from "@/components/Seal";
import { type PeopleFilter, people } from "@/server/admin";
import { requireOwner } from "@/server/owner";
import { ago } from "../time";

export const metadata: Metadata = { title: "People" };
export const dynamic = "force-dynamic";

const FILTERS: [PeopleFilter, string][] = [
  ["all", "Everyone"],
  ["active", "Active this week"],
  ["email", "Email"],
  ["oc", "orangecheck"],
  ["no-identity", "No identity yet"],
  ["suspended", "Suspended"],
];

export default async function AdminPeople({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  // Every page checks for itself: a layout's check alone still streams the page to anyone.
  await requireOwner();
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 120);
  const filter = (FILTERS.find(([f]) => f === sp.filter)?.[0] ?? "all") as PeopleFilter;
  const rows = await people(q, filter);
  const href = (f: PeopleFilter) =>
    `/admin/people?${new URLSearchParams({ ...(q ? { q } : {}), ...(f === "all" ? {} : { filter: f }) }).toString()}`;
  return (
    <div className="adm-page">
      <header className="adm-head">
        <div>
          <p className="kicker">People</p>
          <h1>Everyone with an account</h1>
        </div>
      </header>
      <form className="adm-search" action="/admin/people">
        <label htmlFor="q" className="sr-only">
          Find a person
        </label>
        <input
          id="q"
          name="q"
          defaultValue={q}
          placeholder="Name, email, id or did:oc"
          autoComplete="off"
        />
        {filter !== "all" ? <input type="hidden" name="filter" value={filter} /> : null}
        <button type="submit" className="btn">
          Find
        </button>
      </form>
      <nav className="chips" aria-label="Show">
        {FILTERS.map(([f, label]) => (
          <Link key={f} href={href(f)} aria-current={f === filter ? "true" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <p className="small muted">
        {rows.length} {rows.length === 1 ? "person" : "people"}
        {q ? ` matching "${q}"` : ""}
      </p>
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th scope="col">Person</th>
              <th scope="col">Ways in</th>
              <th scope="col">Identity</th>
              <th scope="col">Ventures</th>
              <th scope="col">Last seen</th>
              <th scope="col">Joined</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={p.suspended ? "off" : undefined}>
                <td>
                  <Link href={`/admin/people/${p.id}`} className="who">
                    <Seal hex={p.id} size={30} />
                    <span>
                      <strong>{p.name || "No name yet"}</strong>
                      <span className="small muted">{p.email ?? p.id}</span>
                    </span>
                  </Link>
                </td>
                <td>
                  <span className="ways">
                    {p.email ? <span className="pill">email</span> : null}
                    {p.didOc ? <span className="pill">orangecheck</span> : null}
                    {p.keys ? (
                      <span className="pill">
                        {p.keys} key{p.keys === 1 ? "" : "s"}
                      </span>
                    ) : null}
                  </span>
                </td>
                <td>
                  {p.didOc ? (
                    <span className="small">its own</span>
                  ) : p.didConnect ? (
                    <span className="small">made by Cohold</span>
                  ) : (
                    <span className="pill warn">none yet</span>
                  )}
                </td>
                <td className="num">{p.ventures}</td>
                <td>
                  {p.suspended ? (
                    <span className="stamp danger small-stamp">Suspended</span>
                  ) : (
                    <span className="small">
                      {p.sessions ? (
                        <>
                          <span className="live-dot" aria-hidden="true" />
                          <span className="sr-only">Signed in now. Last seen </span>
                        </>
                      ) : null}
                      {ago(p.lastSeen)}
                    </span>
                  )}
                </td>
                <td className="small">{ago(p.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
