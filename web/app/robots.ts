import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const origin = process.env.PUBLIC_ORIGIN ?? "https://cohold.space";
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/home", "/drafts", "/key", "/invite", "/signin", "/api"],
      },
    ],
    sitemap: `${origin}/sitemap.xml`,
  };
}
