"use client";

/**
 * Two seals, side by side, that slide together and lie as one when they are the same: the check a
 * person can make by eye that two roots match. Different roots stay apart under a ≠. The slide
 * waits until the pair is on screen and `ready` (after a replay finishes, say); with reduced motion
 * a matching pair is simply shown as one.
 */
import { useEffect, useRef, useState } from "react";
import { Seal } from "./Seal";

export function SealLock({
  a,
  b,
  labelA,
  labelB,
  size = 176,
  ready = true,
  say = "Identical, line for line.",
}: {
  a: string;
  b: string;
  labelA: string;
  labelB: string;
  size?: number;
  ready?: boolean;
  say?: string;
}) {
  const [seen, setSeen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (e) => {
        if (!e.some((x) => x.isIntersecting)) return;
        io.disconnect();
        setSeen(true);
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const same = a === b;
  const locked = same && ready && seen;
  return (
    <div
      ref={box}
      className={`lock${locked ? " locked" : ""}${same ? "" : " apart"}`}
      style={{ "--lock": `${String(size)}px` } as React.CSSProperties}
    >
      <figure className="lock-a">
        <Seal hex={a} size={size} label="STATE" />
        <figcaption>{labelA}</figcaption>
      </figure>
      {same ? null : (
        <span className="lock-ne" aria-hidden="true">
          ≠
        </span>
      )}
      <figure className="lock-b">
        <Seal hex={b} size={size} label="STATE" />
        <figcaption>{labelB}</figcaption>
      </figure>
      <p className="lock-say" aria-live="polite">
        {same ? (locked ? say : " ") : "These roots differ."}
      </p>
    </div>
  );
}
