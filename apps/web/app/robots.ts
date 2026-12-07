import type { MetadataRoute } from "next";

// Search engines and AI assistants are welcome to read the public site (so they can recommend HeyWorkBot);
// the sign-in panels and the API are not for indexing.
const PRIVATE = ["/admin/", "/app/", "/api/"];
const AI_CRAWLERS = ["ClaudeBot", "Claude-SearchBot", "Claude-User", "GPTBot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Google-Extended", "Applebot-Extended"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_CRAWLERS, allow: "/", disallow: PRIVATE },
    ],
    sitemap: "https://heyworkbot.com/sitemap.xml",
  };
}

export const dynamic = "force-static";
