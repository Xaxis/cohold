/**
 * A seal drawn from a hash (lib/seal.ts): a venture's from its formation record, a state's from its
 * root. Works on the server and in the browser alike: it has no state and no effects.
 *
 * A turning seal draws each band on an <svg> of its own and turns the element, not the lines in it:
 * the browser then turns a picture it already drew, instead of redrawing thousands of segments every
 * frame.
 */
import type { CSSProperties } from "react";
import { type SealGeometry, sealGeometry } from "@/lib/seal";

const BOX = "-100 -100 200 200";

function Band({ g, i, id, unit }: { g: SealGeometry; i: number; id: string; unit: number }) {
  const b = g.bands[i];
  if (!b) return null;
  return (
    <g strokeWidth={b.width * unit} opacity={b.opacity}>
      {Array.from({ length: b.copies }, (_, k) => (
        <use
          // biome-ignore lint/suspicious/noArrayIndexKey: a band's copies are fixed and never reorder
          key={k}
          href={`#${id}-b${String(i)}`}
          transform={k ? `rotate(${(k * b.turn).toFixed(3)})` : undefined}
        />
      ))}
    </g>
  );
}

export function Seal({
  hex,
  size,
  label = "COHOLD",
  title,
  turning = false,
  detail,
  className,
}: {
  hex: string;
  size: number;
  /** Micro-printed around the rim with the hash, as on a banknote. */
  label?: string;
  /** Read out for a screen reader; without it the seal is decoration. */
  title?: string;
  /** Its bands turn slowly, each its own way (never with reduced motion). */
  turning?: boolean;
  detail?: number;
  className?: string;
}) {
  const simple = size < 72;
  const g = sealGeometry(hex, detail ?? (size >= 160 ? 1 : 0.7), simple);
  const id = `seal-${hex.replace(/[^0-9a-z]/gi, "").slice(0, 16)}-${String(size)}`;
  // Stroke widths are in px at the drawn size: the box is 200 units across.
  const weight = size >= 360 ? 1.5 : size >= 200 ? 1.2 : simple ? 1.3 : 1;
  const unit = (200 / size) * weight;
  const ring = g.text;
  const defs = (
    <defs>
      {g.bands.map((b, i) => (
        <path key={`d${String(i)}`} id={`${id}-b${String(i)}`} d={b.d} />
      ))}
      {ring ? (
        <path
          id={`${id}-rim`}
          d={`M ${String(ring)} 0 A ${String(ring)} ${String(ring)} 0 1 1 ${String(-ring)} 0 A ${String(ring)} ${String(ring)} 0 1 1 ${String(ring)} 0`}
        />
      ) : null}
    </defs>
  );
  const frame = (
    <>
      {g.rules.map((r) => (
        <circle key={r} r={r} strokeWidth={0.7 * unit} opacity={0.55} />
      ))}
      {ring ? (
        <text fill="currentColor" stroke="none" fontFamily="var(--mono)" fontSize="3.3">
          <textPath
            href={`#${id}-rim`}
            textLength={(2 * Math.PI * ring * 0.995).toFixed(1)}
            lengthAdjust="spacing"
          >
            {`${label} · ${hex} · `.repeat(3)}
          </textPath>
        </text>
      ) : null}
      <circle r={simple ? 4 : 2.6} fill="currentColor" stroke="none" />
    </>
  );
  const a11y = {
    role: title ? "img" : undefined,
    "aria-label": title,
    "aria-hidden": title ? undefined : true,
  } as const;
  const turn = `rotate(${String(g.mark)})`;

  if (!turning) {
    const cls = `seal-svg${className ? ` ${className}` : ""}`;
    const body = (
      <>
        {defs}
        <g transform={turn} fill="none" stroke="currentColor">
          {g.bands.map((_, i) => (
            <Band key={`b${String(i)}`} g={g} i={i} id={id} unit={unit} />
          ))}
          {frame}
        </g>
      </>
    );
    return title ? (
      <svg
        className={cls}
        width={size}
        height={size}
        viewBox={BOX}
        focusable="false"
        role="img"
        aria-label={title}
      >
        <title>{title}</title>
        {body}
      </svg>
    ) : (
      <svg
        className={cls}
        width={size}
        height={size}
        viewBox={BOX}
        focusable="false"
        aria-hidden="true"
      >
        {body}
      </svg>
    );
  }

  const style = { "--s": `${String(size)}px` } as CSSProperties;
  return (
    <div
      className={`seal-svg seal-stack turning${className ? ` ${className}` : ""}`}
      style={style}
      {...a11y}
    >
      <svg viewBox={BOX} focusable="false" aria-hidden="true">
        {defs}
        <g transform={turn} fill="none" stroke="currentColor">
          {frame}
        </g>
      </svg>
      {g.bands.map((_, i) => (
        <svg
          key={`s${String(i)}`}
          className={`b${String(i)}`}
          viewBox={BOX}
          focusable="false"
          aria-hidden="true"
        >
          <g transform={turn} fill="none" stroke="currentColor">
            <Band g={g} i={i} id={id} unit={unit} />
          </g>
        </svg>
      ))}
    </div>
  );
}
