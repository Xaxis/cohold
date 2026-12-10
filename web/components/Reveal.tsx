"use client";

/**
 * Brings a block in as it scrolls into view. Only blocks still below the fold when the page wakes
 * are held back, so nothing on screen ever blinks out, and without script (or with reduced motion)
 * every block simply shows.
 */
import { useEffect, useRef } from "react";

export function Reveal({
  children,
  className,
  delay = 0,
  as: Tag = "div",
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
  /** Milliseconds after it comes into view, to stagger a row. */
  delay?: number;
  as?: "div" | "section" | "li" | "figure" | "article";
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < innerHeight * 0.92) {
      el.classList.add("shown");
      return;
    }
    el.classList.add("held");
    const io = new IntersectionObserver(
      (seen) => {
        if (!seen.some((s) => s.isIntersecting)) return;
        el.classList.remove("held");
        el.classList.add("shown");
        io.disconnect();
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const style = delay ? ({ "--delay": `${String(delay)}ms` } as React.CSSProperties) : undefined;
  return (
    <Tag
      ref={ref as React.Ref<never>}
      className={`reveal${className ? ` ${className}` : ""}`}
      style={style}
      {...rest}
    >
      {children}
    </Tag>
  );
}
