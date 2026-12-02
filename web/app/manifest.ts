import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Cohold",
    short_name: "Cohold",
    description: "Own what you back. Govern what you own. Verify all of it.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f5f0",
    theme_color: "#17181b",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
