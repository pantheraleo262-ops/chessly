import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date("2026-12-31T00:00:00Z");

  return [
    {
      url: "https://chessly-psi.vercel.app",
      lastModified,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: "https://chessly-psi.vercel.app/blunders",
      lastModified,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: "https://chessly-psi.vercel.app/guide",
      lastModified,
      changeFrequency: "monthly",
      priority: 0.7,
    },
  ];
}
