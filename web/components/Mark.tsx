/** Cohold's mark: a ring holding an interlaced rosette, the seal every venture's is cut from. */
const petals = (rot: number) => {
  let d = "";
  for (let i = 0; i <= 96; i++) {
    const t = (i / 96) * 2 * Math.PI;
    const r = 6.5 + 4.5 * Math.sin(6 * t);
    d += `${i ? "L" : "M"}${(r * Math.cos(t + rot)).toFixed(2)} ${(r * Math.sin(t + rot)).toFixed(2)}`;
  }
  return d;
};
/** The rosette's two interlaced petal paths, in a -16..16 box (also drawn by OgCard). */
export const MARK_PETALS = [petals(0), petals(Math.PI / 6)] as const;
const [A, B] = MARK_PETALS;

export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="-16 -16 32 32"
      fill="none"
      stroke="currentColor"
      aria-hidden="true"
    >
      <circle r="14" strokeWidth="2" />
      <path d={A} strokeWidth="1.6" strokeLinejoin="round" />
      <path d={B} strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}
