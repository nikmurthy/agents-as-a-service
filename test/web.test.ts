import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Hono } from "hono";
import { byteRange, webSite } from "../src/web.js";

const dir = mkdtempSync(join(tmpdir(), "web-"));
const out = join(dir, "out");
mkdirSync(join(out, "_next", "static"), { recursive: true });
writeFileSync(join(out, "index.html"), "<h1>HeyWorkBot</h1>");
writeFileSync(join(out, "privacy.html"), "<h1>Privacy notice</h1>");
writeFileSync(join(out, "_next", "static", "app.js"), "console.log(1)");
writeFileSync(join(out, "opengraph-image"), "PNG");
mkdirSync(join(out, "video"));
writeFileSync(join(out, "video", "clip.mp4"), "0123456789");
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

test("videos are served as video/mp4 with byte ranges, so Safari will play them", async () => {
  const whole = await app.request("/video/clip.mp4");
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("content-type"), "video/mp4");
  assert.equal(whole.headers.get("accept-ranges"), "bytes");
  assert.equal(await whole.text(), "0123456789");

  const part = await app.request("/video/clip.mp4", { headers: { Range: "bytes=2-5" } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 2-5/10");
  assert.equal(await part.text(), "2345");

  const tail = await app.request("/video/clip.mp4", { headers: { Range: "bytes=-3" } });
  assert.equal(await tail.text(), "789");
  const open = await app.request("/video/clip.mp4", { headers: { Range: "bytes=8-" } });
  assert.equal(await open.text(), "89");

  const bad = await app.request("/video/clip.mp4", { headers: { Range: "bytes=20-30" } });
  assert.equal(bad.status, 416);
  assert.equal(bad.headers.get("content-range"), "bytes */10");

  assert.equal(byteRange("bytes=0-1,4-5", 10), undefined);   // several ranges: send the whole file
  assert.equal(byteRange(undefined, 10), undefined);
});

test("no public page or sign-in screen says where data is stored or hosted (owner's rule, 23 Dec 2026)", () => {
  const root = new URL("..", import.meta.url).pathname;
  const files = ["apps/web/app", "apps/web/components", "apps/web/lib", "apps/web/public", "apps/admin/src"].flatMap((d) =>
    (readdirSync(join(root, d), { recursive: true }) as string[]).filter((f) => /\.(tsx?|txt)$/.test(f)).map((f) => join(root, d, f)));
  assert.ok(files.length > 50, "found the files to check");
  for (const f of files) {
    const text = readFileSync(f, "utf8").replaceAll("Europe/London", "");
    assert.ok(!/(hosted|stored|kept|run|hosting is|servers?) in (London|the UK|the EU)|UK[- ](hosted|servers?)/i.test(text), f);
  }
});
