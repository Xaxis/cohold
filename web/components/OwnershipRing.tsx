/**
 * Who owns a venture, as one ring: an arc per owner in that owner's ink, solid for what has vested
 * and pale for what has not yet. The arcs ease to their new lengths as the block changes, so moving
 * through time shows shares vest and owners arrive.
 */
export interface RingOwner {
  key: string;
  shares: number;
  vested: number;
  tone: number;
}

const R = 42;
const C = 2 * Math.PI * R;

export function OwnershipRing({
  owners,
  size = 240,
  children,
  label,
}: {
  owners: RingOwner[];
  size?: number;
  /** Set in the ring's open centre. */
  children?: React.ReactNode;
  /** What a screen reader hears; without it the ring is decoration beside a table. */
  label?: string;
}) {
  const total = owners.reduce((n, o) => n + o.shares, 0);
  const gap = owners.length > 1 ? 0.9 : 0;
  let at = 0;
  const arcs = owners.map((o) => {
    const len = total ? (o.shares / total) * C : 0;
    const start = at;
    at += len;
    const body = Math.max(0, len - gap);
    const vested = o.shares ? (o.vested / o.shares) * body : 0;
    return { o, start, body, vested };
  });
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        role={label ? "img" : undefined}
        aria-label={label}
        aria-hidden={label ? undefined : true}
      >
        <circle r={R} cx="50" cy="50" className="ring-track" />
        <g transform="rotate(-90 50 50)">
          {arcs.map(({ o, start, body, vested }) => (
            <g key={o.key} className={`o${String(o.tone % 6)}`}>
              <circle
                r={R}
                cx="50"
                cy="50"
                className="ring-un"
                strokeDasharray={`${body.toFixed(3)} ${C.toFixed(3)}`}
                strokeDashoffset={(-start).toFixed(3)}
              />
              <circle
                r={R}
                cx="50"
                cy="50"
                className="ring-v"
                strokeDasharray={`${vested.toFixed(3)} ${C.toFixed(3)}`}
                strokeDashoffset={(-start).toFixed(3)}
              />
            </g>
          ))}
        </g>
      </svg>
      {children ? <div className="ring-mid">{children}</div> : null}
    </div>
  );
}
