// One "Services and prices" list (HWB-069). No database needed.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL ??= "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY ??= Buffer.alloc(32, 1).toString("base64");
process.env.SIGNING_SECRET ??= "test-signing-secret";
process.env.AGENT_MODE = "mock";

const { mergeServicesAndPrices } = await import("../src/services-merge.js");
const { tenantSummary } = await import("../src/agents/runner.js");

test("an old business with a separate price guide still gives the agent its price ranges", () => {
  const tenant: any = { name: "Mark's Floors", settings: {
    tone: "Warm", signOff: "Mark", timezone: "Europe/London", workingHours: { days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00" },
    services: [{ name: "Measure-up and quote visit", price: "Free" }, { name: "Fitting job" }],
    priceGuide: [{ item: "Laminate, fitting only", range: "£12–£18 per m²" }],
  } };
  const text = tenantSummary(tenant, new Date("2026-12-22T10:00:00Z"));
  assert.match(text, /Measure-up and quote visit \(Free\)/);
  assert.match(text, /Laminate, fitting only \(£12–£18 per m²\)/);
  assert.match(text, /ranges only, never a firm quote/);
});

test("merging has no duplicates by name, ignoring case, and a service keeps its own price", () => {
  const merged = mergeServicesAndPrices(
    [{ name: "Fitting job", price: "from £45" }, { name: "fitting job" }, { name: "Skirting" }],
    [{ item: "FITTING JOB", range: "£99" }, { item: "skirting", range: "£3 per metre" }, { item: "Underlay", range: "£2 per m²" }]);
  assert.deepEqual(merged, [{ name: "Fitting job", price: "from £45" }, { name: "Skirting", price: "£3 per metre" }, { name: "Underlay", price: "£2 per m²" }]);
});
