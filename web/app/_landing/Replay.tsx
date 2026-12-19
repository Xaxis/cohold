"use client";

/**
 * The verifier at work: the lines it really prints for this venture come up one by one, and when it
 * reaches the state root the two seals, the one Cohold drew and the one your machine draws, slide
 * together and lie as one. With reduced motion everything is simply there.
 *
 * A switch turns Cohold off: the verifier then reads a saved copy of the venture's bundle instead of
 * the site, and prints the same lines to the same root, because nothing in the check needs Cohold.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollX } from "@/components/ScrollX";
import { SealLock } from "@/components/SealLock";

export function Replay({ lines, root, slug }: { lines: string[]; root: string; slug: string }) {
  const [shown, setShown] = useState(lines.length);
  const [gone, setGone] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  /** Types the lines out from the top, unless the reader asked for less motion. */
  const replay = useCallback(() => {
    clearTimeout(timer.current);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(lines.length);
    let n = 0;
    setShown(0);
    const tick = () => {
      n += 1;
      setShown(n);
      if (n < lines.length) timer.current = window.setTimeout(tick, n < 2 ? 450 : 150);
    };
    timer.current = window.setTimeout(tick, 280);
  }, [lines.length]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Typed once, when the replay first scrolls into view; already in view, it is simply there.
  useEffect(() => {
    const el = box.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < innerHeight) return;
    setShown(0);
    const io = new IntersectionObserver(
      (seen) => {
        if (!seen.some((s) => s.isIntersecting)) return;
        io.disconnect();
        replay();
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [replay]);
  const done = shown >= lines.length;
  const flip = (to: boolean) => {
    if (to === gone) return;
    setGone(to);
    replay();
  };
  return (
    <div className="replay" ref={box}>
      <fieldset className="rp-switch">
        <legend className="sr-only">Where the verifier reads the venture from</legend>
        <button type="button" aria-pressed={!gone} onClick={() => flip(false)}>
          <span className="rp-dot on" aria-hidden="true" />
          Cohold is up
        </button>
        <button type="button" aria-pressed={gone} onClick={() => flip(true)}>
          <span className="rp-dot" aria-hidden="true" />
          Cohold is gone
        </button>
        <p className="rp-say" aria-live="polite">
          {gone
            ? `Read from ${slug}.bundle.json, a copy anyone saved from the venture's page. Same records, same Bitcoin blocks, same root.`
            : "Read straight from cohold.space. Now switch Cohold off."}
        </p>
      </fieldset>
      <div className={`term-win${gone ? " gone" : ""}`}>
        <div className="term-bar-top" aria-hidden="true">
          <i />
          <i />
          <i />
          <span>verify/cli.ts</span>
          <b className={`rp-host${gone ? " off" : ""}`}>
            cohold.space {gone ? "offline" : "online"}
          </b>
        </div>
        <ScrollX label="The verifier's output">
          <pre className="shell">
            <span className="p">$ </span>node verify/cli.ts{" "}
            {gone ? `./${slug}.bundle.json` : `https://cohold.space/v/${slug}`}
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
        </ScrollX>
      </div>
      <SealLock
        a={root}
        b={root}
        labelA={gone ? "The saved copy's root" : "Cohold's root"}
        labelB="Your machine's"
        size={220}
        ready={done}
        say={gone ? "Identical, with Cohold gone." : undefined}
      />
    </div>
  );
}
