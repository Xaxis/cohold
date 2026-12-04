import Link from "next/link";
import { Seal } from "@/components/Seal";

export default function NotFound() {
  return (
    <div className="narrow" style={{ textAlign: "center", paddingTop: 24 }}>
      <Seal hex="no-such-record" size={180} label="NOT ON THE REGISTER" className="dim" />
      <h1 style={{ marginTop: 28 }}>Not on the register</h1>
      <p className="lede" style={{ margin: "0 auto 24px" }}>
        There&apos;s nothing at this address.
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
