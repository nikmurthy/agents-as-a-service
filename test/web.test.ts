import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { webSite } from "../src/web.js";

const dir = mkdtempSync(join(tmpdir(), "web-"));
const out = join(dir, "out");
mkdirSync(join(out, "_next", "static"), { recursive: true });
writeFileSync(join(out, "index.html"), "<h1>HeyWorkBot</h1>");
writeFileSync(join(out, "privacy.html"), "<h1>Privacy notice</h1>");
writeFileSync(join(out, "_next", "static", "app.js"), "console.log(1)");
writeFileSync(join(out, "opengraph-image"), "PNG");
writeFileSync(join(dir, "secret.txt"), "not part of the site");

const app = new Hono();
app.route("/", webSite(out));
app.get("*", (c) => c.text("rest of the platform", 404));

test("the website: pages, assets and share image, with their own headers", async () => {
  const home = await app.request("/");
  assert.equal(home.status, 200);
  assert.equal(await home.text(), "<h1>HeyWorkBot</h1>");
  assert.match(home.headers.get("content-type")!, /text\/html/);
  assert.match(home.headers.get("content-security-policy")!, /frame-ancestors 'none'/);
  assert.equal(home.headers.get("x-frame-options"), "DENY");

  assert.equal(await (await app.request("/privacy")).text(), "<h1>Privacy notice</h1>");
  const js = await app.request("/_next/static/app.js");
  assert.match(js.headers.get("cache-control")!, /immutable/);
  assert.equal((await app.request("/opengraph-image")).headers.get("content-type"), "image/png");
});

test("the website's analytics key comes from the POSTHOG_KEY setting, and only if it looks like one", async () => {
  const before = process.env.POSTHOG_KEY;
  try {
    delete process.env.POSTHOG_KEY;
    assert.deepEqual(await (await app.request("/analytics.json")).json(), {});
    process.env.POSTHOG_KEY = "phc_abc123";
    assert.deepEqual(await (await app.request("/analytics.json")).json(), { posthogKey: "phc_abc123" });
    process.env.POSTHOG_KEY = "phx_personal_secret";
    assert.deepEqual(await (await app.request("/analytics.json")).json(), {});
  } finally {
    if (before === undefined) delete process.env.POSTHOG_KEY; else process.env.POSTHOG_KEY = before;
  }
  assert.match((await app.request("/")).headers.get("content-security-policy")!, /connect-src 'self' https:\/\/eu\.i\.posthog\.com/);
});

test("the website never serves anything outside its folder, and leaves the rest of the platform alone", async () => {
  for (const p of ["/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt", "/%E0%A4%A"]) {
    const r = await app.request(p);
    assert.notEqual(await r.text(), "not part of the site", p);
  }
  assert.equal(await (await app.request("/admin/")).text(), "rest of the platform");
  assert.equal(await (await app.request("/app/")).text(), "rest of the platform");
  assert.equal(await (await app.request("/nothing-here")).text(), "rest of the platform");
});
