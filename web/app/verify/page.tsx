import type { Metadata } from "next";
import { Verifier } from "./Verifier";

export const metadata: Metadata = {
  title: "Verify a venture",
  description:
    "Check a venture's charter, cap table and votes yourself: every signature, every Bitcoin anchor, in your own browser.",
};

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const v = (await searchParams).v ?? "";
  return (
    <div className="narrow stack" style={{ maxWidth: 860 }}>
      <p className="kicker">Don&apos;t trust Cohold</p>
      <h1>Verify a venture</h1>
      <p className="lede">
        This page runs the checks in your browser, with the same open code anyone can run: it
        verifies every signature, checks every timestamp against Bitcoin block headers from
        mempool.space, and rebuilds who owns what. Cohold only hands over the records.
      </p>
      <Verifier initial={v} />
    </div>
  );
}
