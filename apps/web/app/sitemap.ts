import type { MetadataRoute } from "next";
import { POSTS } from "@/lib/posts";
import { INDUSTRIES } from "@/lib/industries";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://heyworkbot.com/" },
    { url: "https://heyworkbot.com/for" },
    ...INDUSTRIES.map((i) => ({ url: `https://heyworkbot.com/for/${i.slug}` })),
    { url: "https://heyworkbot.com/ai-cheat-sheet" },
    { url: "https://heyworkbot.com/our-story" },
    { url: "https://heyworkbot.com/pricing" },
    { url: "https://heyworkbot.com/faq" },
    { url: "https://heyworkbot.com/blog" },
    ...POSTS.map((p) => ({ url: `https://heyworkbot.com/blog/${p.slug}`, lastModified: p.published })),
    { url: "https://heyworkbot.com/privacy" },
    { url: "https://heyworkbot.com/terms" },
  ];
}

export const dynamic = "force-static";
