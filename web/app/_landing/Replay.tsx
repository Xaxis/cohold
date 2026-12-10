"use client";

/**
 * The verifier at work: the lines it really prints for this venture come up one by one, and when it
 * reaches the state root the two seals, the one Cohold drew and the one your machine draws, slide
 * together and lie as one. With reduced motion everything is simply there.
 */
import { useEffect, useRef, useState } from "react";
import { SealLock } from "@/components/SealLock";

export function Replay({ lines, root, slug }: { lines: string[]; root: string; slug: string }) {
  const [shown, setShown] = useState(lines.length);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < innerHeight) return;
    setShown(0);
    let timer = 0;
    const io = new IntersectionObserver(
      (seen) => {
        if (!seen.some((s) => s.isIntersecting)) return;
        io.disconnect();
        let n = 0;
        const tick = () => {
          n += 1;
          setShown(n);
          if (n < lines.length) timer = window.setTimeout(tick, n < 2 ? 500 : 170);
        };
        timer = window.setTimeout(tick, 300);
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, [lines.length]);
  const done = shown >= lines.length;
  return (
    <div className="replay" ref={box}>
      <div className="term-win">
        <div className="term-bar-top" aria-hidden="true">
          <i />
          <i />
          <i />
          <span>verify/cli.ts</span>
        </div>
        <pre className="shell">
          <span className="p">$ </span>node verify/cli.ts https://cohold.space/v/{slug}
          {"\n"}
          {lines.slice(0, shown).map((l, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed lines, shown in order
              key={i}
              className={
                l.startsWith("  state root") ? "hl" : l.startsWith("Confirmed") ? "ok" : ""
              }
            >
              {l}
              {"\n"}
            </span>
          ))}
          {done ? null : <span className="cursor" aria-hidden="true" />}
        </pre>
      </div>
      <SealLock a={root} b={root} labelA="Cohold's root" labelB="Your machine's" ready={done} />
    </div>
  );
}
