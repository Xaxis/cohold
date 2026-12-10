import Link from "next/link";
import { Seal } from "@/components/Seal";

export default function NotFound() {
  return (
    <div className="narrow lost">
      <div className="lost-seal">
        <Seal hex="no-such-record" size={220} label="NOT ON THE REGISTER" className="dim" />
        <span className="stamp danger">Void</span>
      </div>
      <h1>Not on the register</h1>
      <p className="lede">
        There&apos;s nothing at this address. No record here hashes to it, and no venture answers to
        it.
      </p>
      <p className="row" style={{ justifyContent: "center" }}>
        <Link className="btn primary" href="/">
          Go home
        </Link>
        <Link className="btn" href="/ventures">
          Browse ventures
        </Link>
      </p>
    </div>
  );
}
