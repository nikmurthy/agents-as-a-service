// Website SEO settings: changes applied to the built pages and their Next.js data as they're served. No database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applySeo, effective, pageOf } from "../src/seo.js";

const HTML = `<html><head><title>Pricing · HeyWorkBot</title><meta name="description" content="Old &amp; plain"/>` +
  `<meta property="og:title" content="Try it"/><meta property="og:image" content="https://heyworkbot.com/opengraph-image?1"/>` +
  `<meta property="og:image:type" content="image/png"/><meta name="twitter:title" content="Try it"/></head><body><p>Old &amp; plain</p>` +
  `<script>self.__next_f.push([1,"[\\"$\\",\\"title\\",\\"0\\",{\\"children\\":\\"Pricing · HeyWorkBot\\"}],[\\"$\\",\\"meta\\",\\"1\\",{\\"name\\":\\"description\\",\\"content\\":\\"Old \\u0026 plain\\"}]"])</script></body></html>`;
const TXT = `1:["$","title","0",{"children":"Pricing · HeyWorkBot"}],["$","meta","1",{"name":"description","content":"Old \\"plain\\""}],["$","meta","2",{"property":"og:title","content":"Try it"}]`;

test("which page a built file belongs to", () => {
  assert.equal(pageOf("index.html"), "/");
  assert.equal(pageOf("index.txt"), "/");
  assert.equal(pageOf("__next._full.txt"), "/");
  assert.equal(pageOf("pricing.html"), "/pricing");
  assert.equal(pageOf("pricing/__next.pricing.__PAGE__.txt"), "/pricing");
  assert.equal(pageOf("for/plumbers.html"), "/for/plumbers");
  assert.equal(pageOf("_next/static/x.txt"), undefined);
  assert.equal(pageOf("404.html"), undefined);
});

test("changes go into the HTML tags, the inline data and the data files, safely escaped; page text is untouched", () => {
  const f = { title: `Prices & "plans"`, description: "New <description>", shareTitle: "Share me", shareImage: "11111111-1111-4111-8111-111111111111" };
  const html = applySeo(HTML, "html", f);
  assert.match(html, /<title>Prices &amp; &quot;plans&quot;<\/title>/);
  assert.match(html, /<meta name="description" content="New &lt;description&gt;"\/>/);
  assert.match(html, /<meta property="og:title" content="Share me"\/>/);
  assert.match(html, /<meta name="twitter:title" content="Share me"\/>/);
  assert.match(html, /og:image" content="https:\/\/heyworkbot\.com\/site-images\/11111111-1111-4111-8111-111111111111\.jpg"/);
  assert.match(html, /og:image:type" content="image\/jpeg"/);
  assert.match(html, /<p>Old &amp; plain<\/p>/, "the page's own text isn't changed");
  assert.ok(html.includes(`{\\"children\\":\\"Prices & \\\\\\"plans\\\\\\"\\"}`), "inline data: the title, JSON inside a JS string");
  assert.ok(html.includes(`\\"content\\":\\"New <description>\\"`));
  assert.ok(!html.includes("Pricing · HeyWorkBot"));

  const txt = applySeo(TXT, "txt", f);
  assert.ok(txt.includes(`{"children":"Prices & \\"plans\\""}`));
  assert.ok(txt.includes(`{"name":"description","content":"New <description>"}`));
  assert.ok(txt.includes(`{"property":"og:title","content":"Share me"}`));
  assert.doesNotThrow(() => JSON.parse(`[${txt.slice(2)}]`), "still valid JSON");
});

test("a page's own changes win over the site-wide link-preview defaults; titles and descriptions are per page", () => {
  const o = { "*": { shareTitle: "Everyone", shareImage: "a", shareImageAlt: "Alt", title: "ignored" }, "/faq": { shareTitle: "FAQ", description: "D" } };
  assert.deepEqual(effective(o, "/faq"), { title: undefined, description: "D", shareTitle: "FAQ", shareDescription: undefined, shareImage: "a", shareImageAlt: "Alt" });
  assert.equal(effective(o, "/").title, undefined);
  assert.equal(effective(o, "/").shareTitle, "Everyone");
  assert.equal(applySeo(HTML, "html", {}), HTML);
});
