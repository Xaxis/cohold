"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** The main links, the current one marked for everyone, screen readers included. */
export function Nav({ signedIn, owner = false }: { signedIn: boolean; owner?: boolean }) {
  const path = usePathname();
  const here = (href: string) =>
    path === href || path.startsWith(`${href}/`) ? "page" : undefined;
  return (
    <>
      <Link href="/ventures" className="wide" aria-current={here("/ventures")}>
        Ventures
      </Link>
      <Link href="/verify" aria-current={here("/verify")}>
        Verify
      </Link>
      <Link href="/how" className="wide" aria-current={here("/how")}>
        How it works
      </Link>
      <Link href="/pricing" className="wide" aria-current={here("/pricing")}>
        Pricing
      </Link>
      {owner ? (
        <Link href="/admin" className="wide" aria-current={here("/admin")}>
          Admin
        </Link>
      ) : null}
      {signedIn ? (
        <Link href="/home" className="btn small" aria-current={here("/home")}>
          Your ventures
        </Link>
      ) : (
        <Link href="/signin" className="btn small">
          Sign in
        </Link>
      )}
    </>
  );
}
