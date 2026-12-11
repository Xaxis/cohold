"use client";

/**
 * What leaves your hands, drawn as three rings: your device at the centre, Cohold around it, and
 * the services Cohold or your browser talks to on the rim. Choosing a flow lights its path from
 * the centre outward and says exactly what travels, and why.
 */
import { useState } from "react";

export interface Flow {
  id: string;
  who: string;
  ring: 0 | 1 | 2;
  /** Degrees around the ring, 0 at the top. */
  at: number;
  gets: string;
  why: string;
  /** Only when you choose it (email sign-in, orangecheck, verifying). */
  when?: string;
}

const R = [0, 92, 158];
const pos = (ring: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return { x: 200 + (R[ring] ?? 0) * Math.cos(a), y: 200 + (R[ring] ?? 0) * Math.sin(a) };
};

export function PrivacyMap({ flows }: { flows: Flow[] }) {
  const [on, setOn] = useState(flows[0]?.id ?? "");
  const pick = flows.find((f) => f.id === on) ?? flows[0];
  return (
    <div className="pv-map">
      <svg viewBox="0 0 400 400" className="pv-rings" aria-hidden="true">
        <circle cx="200" cy="200" r="190" className="pv-ring pv-r2" />
        <circle cx="200" cy="200" r="124" className="pv-ring pv-r1" />
        <circle
          cx="200"
          cy="200"
          r="58"
          className={`pv-ring pv-r0${pick?.ring === 0 ? " lit" : ""}`}
        />
        <text x="200" y="196" className="pv-label">
          your device
        </text>
        <text x="200" y="212" className="pv-small">
          keys stay here
        </text>
        <text x="200" y="88" className="pv-small">
          COHOLD
        </text>
        <text x="200" y="22" className="pv-small">
          OTHERS
        </text>
        {flows.map((f) => {
          // What stays with you is the centre itself, lit when chosen.
          if (f.ring === 0) return null;
          const p = pos(f.ring, f.at);
          const lit = f.id === pick?.id;
          return (
            <g key={f.id} className={`pv-node${lit ? " lit" : ""}`}>
              <line x1="200" y1="200" x2={p.x} y2={p.y} className="pv-path" pathLength={1} />
              <circle cx={p.x} cy={p.y} r={lit ? 9 : 6} className="pv-dot" />
              <text
                x={p.x}
                y={p.y + (p.y > 200 ? 24 : -15)}
                className={`pv-name${lit ? " lit" : ""}`}
              >
                {f.who}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="pv-side">
        <ul className="pv-list" aria-label="Where your information goes">
          {flows.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                aria-pressed={f.id === pick?.id}
                onClick={() => setOn(f.id)}
                onMouseEnter={() => setOn(f.id)}
                onFocus={() => setOn(f.id)}
              >
                <span className={`pv-tier t${String(f.ring)}`} aria-hidden="true" />
                {f.who}
              </button>
            </li>
          ))}
        </ul>
        {pick ? (
          <div className="pv-detail" aria-live="polite">
            <p className="kicker" style={{ margin: 0 }}>
              {["Stays with you", "Cohold keeps", "Someone else hears"][pick.ring]}
            </p>
            <h3>{pick.who}</h3>
            <p>
              <b>What: </b>
              {pick.gets}
            </p>
            <p>
              <b>Why: </b>
              {pick.why}
            </p>
            {pick.when ? <p className="hint">{pick.when}</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
