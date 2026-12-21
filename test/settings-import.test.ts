// Set-up help: a website or Google Business Profile becomes suggested services, hours, prices and areas. Only public
// addresses are fetched, the model's answer is checked, contact details are stripped, and nothing is invented.
import { test, after } from "node:test";
import assert from "node:assert/strict";

process.env.AGENT_MODE = "mock";
const { isPrivateAddress, checkUrl, htmlToText, checkSuggestion, suggestFromWebsite, suggestionFromGoogle, ImportError } = await import("../src/settings-import.js");
const { setAnthropicClientForTests } = await import("../src/agents/anthropic-client.js");

const realFetch = globalThis.fetch;
after(() => { globalThis.fetch = realFetch; setAnthropicClientForTests(undefined); });

test("private and local addresses are never fetched", async () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.0.5", "172.20.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "::ffff:127.0.0.1"]) assert.ok(isPrivateAddress(ip), ip);
  assert.ok(!isPrivateAddress("93.184.216.34"));
  await assert.rejects(checkUrl("http://127.0.0.1/admin"), ImportError);
  await assert.rejects(checkUrl("http://169.254.169.254/latest/meta-data"), ImportError);
  await assert.rejects(checkUrl("ftp://example.com"), ImportError);
  await assert.rejects(checkUrl("https://user:pass@93.184.216.34/"), ImportError);
  await assert.rejects(checkUrl("https://93.184.216.34:8080/"), ImportError);
  assert.equal((await checkUrl("93.184.216.34")).protocol, "https:", "no scheme means https");
});

test("HTML becomes plain text without scripts or styles", () => {
  const t = htmlToText("<html><style>p{}</style><script>alert(1)</script><h1>Floors</h1><p>From &pound;45</p></html>");
  assert.equal(t, "Floors\nFrom £45");
});

test("suggestions are checked: bad parts dropped, duplicates removed, contact details stripped", () => {
  const s = checkSuggestion({
    services: [{ name: "Kitchen floors" }, { name: "kitchen floors" }, { name: "Call 07700 900123 for carpets", price: "from £80" }, { name: "" }],
    workingHours: { days: [5, 1, 1], start: "08:00", end: "17:30" },
    priceGuide: [{ item: "Carpet per room", range: "£80-£150" }, { item: "x" }],
    serviceArea: ["bs9", "Bristol", "BS10"],
  });
  assert.deepEqual(s.services.map((x) => x.name), ["Kitchen floors", "Call [number removed] for carpets"]);
  assert.deepEqual(s.workingHours, { days: [1, 5], start: "08:00", end: "17:30" });
  assert.deepEqual(s.priceGuide, [{ item: "Carpet per room", range: "£80-£150" }]);
  assert.deepEqual(s.serviceArea, ["BS9", "BS10"], "town names are left out, districts kept");
  assert.equal(checkSuggestion({ workingHours: { days: [1], start: "18:00", end: "09:00" } }).workingHours, undefined, "hours must end after they start");
  assert.deepEqual(checkSuggestion("nonsense"), { services: [], priceGuide: [], serviceArea: [] });
});

test("a website is read (home plus useful pages on the same site) and turned into suggestions", async () => {
  const fetched: string[] = [];
  globalThis.fetch = (async (u: any) => {
    const url = String(u); fetched.push(url);
    const html = url.endsWith("/services")
      ? "<h2>Services</h2><ul><li>Kitchen floor fitting from £45</li></ul>"
      : `<a href="/services">Our services</a><a href="https://elsewhere.example/prices">Prices</a><p>Open Mon-Fri 8am-5.30pm. Bristol flooring.</p>`;
    return new Response(html, { status: 200, headers: { "content-type": "text/html" } });
  }) as any;
  let sent = "";
  setAnthropicClientForTests({ messages: { create: async (p: any) => { sent = p.messages[0].content; return { content: [{ type: "text", text: JSON.stringify({
    services: [{ name: "Kitchen floor fitting", price: "from £45" }], workingHours: { days: [1, 2, 3, 4, 5], start: "08:00", end: "17:30" }, priceGuide: [], serviceArea: [],
  }) }] }; } } } as any);
  const s = await suggestFromWebsite("http://93.184.216.34/");
  assert.deepEqual(fetched, ["http://93.184.216.34/", "http://93.184.216.34/services"], "only the same site");
  assert.match(sent, /Kitchen floor fitting from £45/);
  assert.deepEqual(s.services, [{ name: "Kitchen floor fitting", price: "from £45" }]);
  assert.equal(s.workingHours?.end, "17:30");
});

test("a website with nothing useful says so", async () => {
  globalThis.fetch = (async () => new Response("<p>Welcome to our lovely website, we are a family business.</p>", { status: 200, headers: { "content-type": "text/html" } })) as any;
  setAnthropicClientForTests({ messages: { create: async () => ({ content: [{ type: "text", text: '{"services":[],"workingHours":null,"priceGuide":[],"serviceArea":[]}' }] }) } } as any);
  await assert.rejects(suggestFromWebsite("http://93.184.216.34/"), /couldn't find services/);
});

test("a Google Business Profile gives its hours and services", () => {
  const s = suggestionFromGoogle({
    regularHours: { periods: [
      { openDay: "MONDAY", openTime: { hours: 8 }, closeTime: { hours: 17, minutes: 30 } },
      { openDay: "SATURDAY", openTime: { hours: 9 }, closeTime: { hours: 13 } },
    ] },
    serviceItems: [{ freeFormServiceItem: { label: { displayName: "Carpet fitting" } }, price: { currencyCode: "GBP", units: "80" } }, { structuredServiceItem: { serviceTypeId: "job_type_id:floor_sanding" } }],
  });
  assert.deepEqual(s.workingHours, { days: [1, 6], start: "08:00", end: "17:30" });
  assert.deepEqual(s.services, [{ name: "Carpet fitting", price: "£80" }, { name: "Floor sanding" }]);
});
