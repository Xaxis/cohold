import { encode } from "uqr";

/** A QR code drawn as one SVG path, dark on white whatever the theme, so every wallet can read it. */
export function Qr({ text, label, size = 232 }: { text: string; label: string; size?: number }) {
  const { data } = encode(text, { ecc: "L", border: 2 });
  let d = "";
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) d += `M${String(x)} ${String(y)}h1v1h-1z`;
    });
  });
  const n = data.length;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${String(n)} ${String(n)}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      style={{ background: "#fff", borderRadius: 4, maxWidth: "100%", height: "auto" }}
    >
      <path d={d} fill="#000" />
    </svg>
  );
}
