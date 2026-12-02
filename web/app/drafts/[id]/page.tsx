import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireViewer } from "@/server/auth/viewer";
import { getDraft } from "@/server/drafts";
import { Builder } from "./Builder";

export const metadata: Metadata = { title: "Charter builder" };

export default async function DraftPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const v = await requireViewer(`/drafts/${id}`);
  const d = await getDraft(id, v);
  if (!d) notFound();
  if (d.status === "formed") {
    return (
      <div className="narrow">
        <h1>{d.data.name}</h1>
        <p>This venture is formed. Its charter changes only by vote now.</p>
      </div>
    );
  }
  return (
    <div className="wrap">
      <Builder
        id={d.id}
        initial={d.data}
        status={d.status}
        recordId={d.record_id}
        me={{ personId: v.personId, addresses: v.addresses }}
        owner={d.owner_id === v.personId}
      />
    </div>
  );
}
