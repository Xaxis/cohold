"use client";

/**
 * Marks the link in a page's contents list for the section being read (aria-current="location"),
 * so a long document always says where the reader is. It watches the sections the list's own
 * "#id" links point at; it renders nothing.
 */
import { useEffect } from "react";

export function Spy({ nav }: { nav: string }) {
  useEffect(() => {
    const list = document.querySelector(nav);
    if (!list) return;
    const links = [...list.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')];
    const parts = links
      .map((a) => document.getElementById(a.hash.slice(1)))
      .filter((x): x is HTMLElement => x !== null);
    const mark = (id: string) => {
      for (const a of links) {
        if (a.hash === `#${id}`) a.setAttribute("aria-current", "location");
        else a.removeAttribute("aria-current");
      }
    };
    const io = new IntersectionObserver(
      (seen) => {
        const top = seen
          .filter((s) => s.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) mark(top.target.id);
      },
      { rootMargin: "-20% 0px -60% 0px" },
    );
    for (const p of parts) io.observe(p);
    return () => io.disconnect();
  }, [nav]);
  return null;
}
