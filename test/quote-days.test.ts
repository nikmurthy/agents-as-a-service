// HWB-073 (a): the quote-day rules are pure, so they are tested without a database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isQuoteDay, quoteDaysBetween, filterQuoteSlots, hasQuoteDays } from "../src/quote-days.js";
import { tenantSettingsSchema } from "../src/settings-schema.js";

// 4 Jan 2027 is a Monday.
test("nothing set: every day counts, slots unchanged", () => {
  assert.equal(hasQuoteDays(undefined), false);
  assert.equal(hasQuoteDays({}), false);
  assert.equal(isQuoteDay(undefined, "2027-01-05"), true);
  const slots = [{ start: "2027-01-05T09:00", end: "2027-01-05T10:00" }];
  assert.deepEqual(filterQuoteSlots({}, slots), slots);
});

test("every Friday", () => {
  const q = { weekly: [5] };
  assert.deepEqual(quoteDaysBetween(q, "2027-01-04", "2027-01-17"), ["2027-01-08", "2027-01-15"]);
  const slots = [
    { start: "2027-01-07T09:00", end: "2027-01-07T10:00" },   // Thursday
    { start: "2027-01-08T09:00", end: "2027-01-08T10:00" },   // Friday
  ];
  assert.deepEqual(filterQuoteSlots(q, slots).map((s) => s.start), ["2027-01-08T09:00"]);
});

test("every other Saturday from 3 Jan", () => {
  const q = { everyNthWeek: [{ weeks: 2, day: 6, from: "2027-01-03" }] };
  assert.deepEqual(quoteDaysBetween(q, "2027-01-01", "2027-02-07"), ["2027-01-09", "2027-01-23", "2027-02-06"]);
});

test("ad hoc dates, combined with weekly", () => {
  const q = { weekly: [5], dates: ["2027-01-12"] };
  assert.deepEqual(quoteDaysBetween(q, "2027-01-11", "2027-01-15"), ["2027-01-12", "2027-01-15"]);
});

test("time window trims slots on quote days", () => {
  const q = { weekly: [5], window: { start: "13:00", end: "17:00" } };
  const slots = [
    { start: "2027-01-08T09:00", end: "2027-01-08T10:00" },
    { start: "2027-01-08T13:00", end: "2027-01-08T14:00" },
    { start: "2027-01-08T16:30", end: "2027-01-08T17:30" },
  ];
  assert.deepEqual(filterQuoteSlots(q, slots).map((s) => s.start), ["2027-01-08T13:00"]);
});

test("settings schema accepts and rejects quoteDays", () => {
  const base = { tone: "Warm", signOff: "Thanks", timezone: "Europe/London", services: [{ name: "Quote" }],
    workingHours: { days: [1, 2, 3, 4, 5], start: "08:00", end: "17:00" }, escalationName: "Sam", spotCheckEvery: 5, reviewerPassScore: 4 };
  assert.ok(tenantSettingsSchema.safeParse({ ...base, quoteDays: { weekly: [5], window: { start: "13:00", end: "17:00" } } }).success);
  assert.ok(tenantSettingsSchema.safeParse(base).success);
  assert.ok(!tenantSettingsSchema.safeParse({ ...base, quoteDays: { weekly: [9] } }).success);
  assert.ok(!tenantSettingsSchema.safeParse({ ...base, quoteDays: { window: { start: "17:00", end: "13:00" } } }).success);
});
