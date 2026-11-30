import type { MetadataRoute } from "next";
import { getAllGuides, getAllNews } from "@/lib/content";
import { absoluteUrl } from "@/lib/site";

export const dynamic = "force-static";

function toDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const news = getAllNews();
  const guides = getAllGuides();

  return [
    { url: absoluteUrl("/"), priority: 1, lastModified: toDate(news[0]?.date) },
    { url: absoluteUrl("/guides/"), priority: 0.8 },
    { url: absoluteUrl("/news/"), priority: 0.7, lastModified: toDate(news[0]?.date) },
    { url: absoluteUrl("/changelog/"), priority: 0.7 },
    ...guides.map((guide) => ({
      url: absoluteUrl(`/guides/${guide.slug}/`),
      priority: 0.7,
      lastModified: toDate(guide.updatedAt),
    })),
    ...news.map((post) => ({
      url: absoluteUrl(`/news/${post.slug}/`),
      priority: 0.6,
      lastModified: toDate(post.date),
    })),
  ];
}
