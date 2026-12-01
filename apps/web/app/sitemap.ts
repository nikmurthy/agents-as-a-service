import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: "https://heyworkbot.com/" }, { url: "https://heyworkbot.com/privacy" }];
}

export const dynamic = "force-static";
