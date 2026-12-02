import Link from "next/link";

export default function NotFound() {
  return (
    <div className="narrow">
      <h1>Not here</h1>
      <p>
        There&apos;s nothing at this address. <Link href="/">Go home</Link> or{" "}
        <Link href="/ventures">browse ventures</Link>.
      </p>
    </div>
  );
}
