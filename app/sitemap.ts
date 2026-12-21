import { MetadataRoute } from "next";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://tony-chat-nine.vercel.app").replace(/\/+$/, "");

export default function sitemap(): MetadataRoute.Sitemap {
  const pages: { path: string; priority: number; changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"] }[] = [
    { path: "", priority: 1, changeFrequency: "weekly" },
    { path: "/store", priority: 0.9, changeFrequency: "weekly" },
    { path: "/usecases", priority: 0.9, changeFrequency: "weekly" },
    { path: "/chat", priority: 0.7, changeFrequency: "monthly" },
    { path: "/settings", priority: 0.6, changeFrequency: "monthly" },
    { path: "/account", priority: 0.5, changeFrequency: "monthly" },
  ];
  return pages.map(({ path, priority, changeFrequency }) => ({
    url: `${SITE_URL}${path}`,
    lastModified: new Date(),
    changeFrequency,
    priority,
  }));
}
