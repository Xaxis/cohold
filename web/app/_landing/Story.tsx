"use client";

/**
 * How a venture forms, told in four scenes. On a wide screen the scene holds still beside the text
 * and changes as each step scrolls past; on a phone each step carries its own scene.
 */
import { useEffect, useRef, useState } from "react";
import { Seal } from "@/components/Seal";

export interface StoryFacts {
  id: string;
  name: string;
  formed: number;
  founders: { name: string; address: string; share: string }[];
}

const STEPS = [
  {
    title: "Draft the charter",
    text: "Name the venture, set founder shares and vesting, and choose who decides what. Every rule reads back as a plain sentence while you write it, and the dangerous ones are flagged.",
  },
  {
    title: "Each founder makes a key",
    text: "A passkey on your own device becomes a Bitcoin signing key, in your browser. No seed phrase, no wallet to install, and Cohold only ever sees the address.",
  },
  {
    title: "Everyone signs the same bytes",
    text: "The charter becomes one exact string of bytes, and its hash becomes its name. Each founder signs that hash. Nothing binds anyone until the last founder signs.",
  },
  {
    title: "Bitcoin dates it",
    text: "Each signature is timestamped into a Bitcoin block and listed by a public witness, so nothing signed in private can rewrite the register later.",
  },
];

function Scene({ i, f }: { i: number; f: StoryFacts }) {
  const [a, b] = f.founders;
  if (i === 0)
    return (
      <div className="sc sc-draft">
        <div className="sc-form">
          <span className="sc-field">
            <small>Venture</small>
            {f.name}
          </span>
          {f.founders.slice(0, 2).map((x) => (
            <span key={x.address} className="sc-field">
              <small>Founder</small>
              <span>
                {x.name} <em>{x.share}</em>
              </span>
            </span>
          ))}
          <span className="sc-field">
            <small>Vesting</small>4 years, 1-year cliff
            <i className="caret" />
          </span>
        </div>
        <p className="sc-plain">
          “A founder&apos;s seat lasts one term of 105,120 blocks (about 2 years). It is not for
          life.”
        </p>
      </div>
    );
  if (i === 1)
    return (
      <div className="sc sc-keys">
        {[a, b].filter(Boolean).map((x) => (
          <div key={x?.address} className="sc-device">
            <svg viewBox="0 0 48 48" width="44" height="44" aria-hidden="true">
              <path d="M24 6c-7 0-12 5-12 12v4M36 22v-4c0-7-5-12-12-12" />
              <path d="M18 24v4c0 6 3 10 6 12M30 24v4c0 4-1 8-3 11M24 18c-3 0-6 2-6 6M24 18c3 0 6 2 6 6M24 24v8" />
            </svg>
            <span className="nm">{x?.name}</span>
            <span className="arrow" aria-hidden="true">
              ↓
            </span>
            <span className="key">
              {x ? `${x.address.slice(0, 10)}…${x.address.slice(-6)}` : ""}
            </span>
            <small>made on this device, never sent</small>
          </div>
        ))}
      </div>
    );
  if (i === 2)
    return (
      <div className="sc sc-sign">
        <pre className="sc-bytes">
          {`{"charter":{"founders":{"term_blocks":105120,…},…},\n "founders":[{"name":"${a?.name ?? ""}","shares":…},…],\n "height":${String(f.formed)},"type":"formation"}`}
        </pre>
        <div className="sc-hash">
          <span className="label">SHA-256</span>
          <Seal hex={f.id} size={64} />
          <code>{f.id.slice(0, 24)}…</code>
        </div>
        <div className="sc-sigs">
          {[a, b].filter(Boolean).map((x) => (
            <span key={x?.address} className="stamp seal">
              {x?.name} signed
            </span>
          ))}
        </div>
      </div>
    );
  return (
    <div className="sc sc-chain">
      <div className="sc-blocks">
        {[-2, -1, 0, 1, 2].map((d) => (
          <span key={d} className={`blk${d === 0 ? " hit" : ""}`}>
            <b className="num">{(f.formed + d).toLocaleString("en-US")}</b>
            {d === 0 ? <small>{f.id.slice(0, 8)} anchored</small> : <small>block</small>}
          </span>
        ))}
      </div>
      <div className="sc-witness">
        <span className="stamp ink">Listed by the witness</span>
        <span className="small muted">
          A signature counts from the later of its anchor and its listing.
        </span>
      </div>
    </div>
  );
}

export function Story({ facts }: { facts: StoryFacts }) {
  const [on, setOn] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (seen) => {
        for (const s of seen)
          if (s.isIntersecting) setOn(Number((s.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    for (const el of refs.current) if (el) io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="story">
      <div className="story-stage" aria-hidden="true">
        <div className="story-frame">
          {STEPS.map((s, i) => (
            <div key={s.title} className={`story-scene${on === i ? " on" : ""}`}>
              <Scene i={i} f={facts} />
            </div>
          ))}
          <ol className="story-dots">
            {STEPS.map((s, i) => (
              <li key={s.title} className={on === i ? "on" : on > i ? "done" : ""} />
            ))}
          </ol>
        </div>
      </div>
      <ol className="story-steps">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            data-i={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
            className={on === i ? "on" : ""}
          >
            <span className="story-n">{String(i + 1).padStart(2, "0")}</span>
            <h3>{s.title}</h3>
            <p>{s.text}</p>
            <div className="story-inline" aria-hidden="true">
              <Scene i={i} f={facts} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
