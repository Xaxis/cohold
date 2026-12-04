import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cohold",
    short_name: "Cohold",
    description: "Own what you back. Govern what you own. Verify all of it.",
    start_url: "/",
    display: "standalone",
    background_color: "#f1ede2",
    theme_color: "#0a0f19",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
