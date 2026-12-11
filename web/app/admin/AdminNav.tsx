"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  ["/admin", "Overview", "M3 12h4l3-8 4 16 3-8h4"],
  [
    "/admin/people",
    "People",
    "M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a6 6 0 0 1 12 0M16 4a4 4 0 0 1 0 7M22 21a6 6 0 0 0-4-5.6",
  ],
  ["/admin/ventures", "Ventures", "M4 20V8l8-5 8 5v12M9 20v-6h6v6"],
  ["/admin/register", "Register", "M12 3v18M3 8h18M3 16h18"],
  ["/admin/activity", "Activity", "M4 6h16M4 12h10M4 18h13"],
  [
    "/admin/system",
    "System",
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12h2M3 12h2M12 3v2M12 19v2M17 7l1.5-1.5M5.5 18.5L7 17M17 17l1.5 1.5M5.5 5.5L7 7",
  ],
] as const;

export function AdminNav({ waiting }: { waiting: number }) {
  const path = usePathname();
  return (
    <nav className="adm-nav" aria-label="Owner's desk">
      {LINKS.map(([href, label, d]) => {
        const here = href === "/admin" ? path === href : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={here ? "page" : undefined}>
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d={d} />
            </svg>
            <span>{label}</span>
            {href === "/admin" && waiting > 0 ? (
              <b className="adm-count">
                {waiting}
                <span className="sr-only"> waiting</span>
              </b>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
