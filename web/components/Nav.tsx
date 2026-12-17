"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const PAGES = [
  { href: "/ventures", name: "Ventures" },
  { href: "/verify", name: "Verify" },
  { href: "/how", name: "How it works" },
  { href: "/connect", name: "Assistants" },
  { href: "/pricing", name: "Pricing" },
];

/**
 * The main links, the current one marked for everyone, screen readers included. On a phone they
 * fold into a menu beside the sign-in button, which closes when a link in it is followed.
 */
export function Nav({ signedIn, owner = false }: { signedIn: boolean; owner?: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const here = (href: string) =>
    path === href || path.startsWith(`${href}/`) ? "page" : undefined;
  const pages = owner ? [...PAGES, { href: "/admin", name: "Admin" }] : PAGES;
  return (
    <>
      {pages.map((p) => (
        <Link key={p.href} href={p.href} className="wide" aria-current={here(p.href)}>
          {p.name}
        </Link>
      ))}
      {signedIn ? (
        <Link href="/home" className="btn small primary" aria-current={here("/home")}>
          Your ventures
        </Link>
      ) : (
        <Link href="/signin" className="btn small primary">
          Sign in
        </Link>
      )}
      <details className="nav-menu" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary>
          <span className="when-shut">Menu</span>
          <span className="when-open">Close</span>
        </summary>
        <div className="nav-menu-list">
          {pages.map((p) => (
            <Link
              key={p.href}
              href={p.href}
              aria-current={here(p.href)}
              onClick={() => setOpen(false)}
            >
              {p.name}
            </Link>
          ))}
        </div>
      </details>
    </>
  );
}
