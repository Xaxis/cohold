import type { Metadata } from "next";
import { waiting } from "@/server/admin";
import { ownerFresh, requireOwner } from "@/server/owner";
import { AdminNav } from "./AdminNav";
import { FreshNote } from "./FreshNote";
import "./admin.css";

export const metadata: Metadata = {
  title: { default: "Owner's desk", template: "%s · Owner's desk" },
  robots: { index: false, follow: false },
};

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const v = await requireOwner();
  const w = await waiting();
  return (
    <div className="adm">
      <aside className="adm-rail">
        <div className="adm-brand">
          <p className="kicker" style={{ margin: 0 }}>
            Cohold
          </p>
          <strong>Owner's desk</strong>
        </div>
        <AdminNav waiting={w.length} />
        <p className="adm-who small">
          Signed in as {v.name || v.email || "the owner"}
          <br />
          <span className="mono">build {process.env.COHOLD_BUILD ?? "dev"}</span>
        </p>
      </aside>
      <div className="adm-main">
        {ownerFresh(v) ? null : <FreshNote />}
        {children}
      </div>
    </div>
  );
}
