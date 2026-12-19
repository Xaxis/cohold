import { ImageResponse } from "next/og";
import { MARK_PETALS } from "@/components/Mark";

// The home-screen icon iPhones and iPads use (they don't read SVG icons): the favicon's ink tile
// and white mark, square, since the system rounds the corners itself.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0c0c10",
      }}
    >
      <svg
        width="116"
        height="116"
        viewBox="-16 -16 32 32"
        fill="none"
        stroke="#ffffff"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {/* No <title>: the image renderer draws it as text. */}
        <circle r="14" strokeWidth="2" />
        {MARK_PETALS.map((d) => (
          <path key={d} d={d} strokeWidth="1.6" />
        ))}
      </svg>
    </div>,
    size,
  );
}
