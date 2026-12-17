import type { MetadataRoute } from "next";
import { listedVentures } from "@/server/ventures";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const origin = process.env.PUBLIC_ORIGIN ?? "https://cohold.space";
  const ventures = await listedVentures(200).catch(() => []);
  return [
    ...[
      "/",
      "/how",
      "/verify",
      "/ventures",
      "/connect",
      "/pricing",
      "/privacy",
      "/terms",
      "/signin",
    ].map((p) => ({
      url: `${origin}${p === "/" ? "" : p}`,
    })),
    ...ventures.map((v) => ({ url: `${origin}/v/${v.slug}`, lastModified: v.formed_at })),
  ];
}
