/** Structured data for search engines and AI assistants (schema.org). "<" is escaped so text can't close the tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export const ORG = {
  "@type": "Organization",
  name: "HeyWorkBot",
  url: "https://heyworkbot.com/",
};
