// Website forms from any builder land as the same enquiry: name, email, phone and message found wherever they are.
import { test } from "node:test";
import assert from "node:assert/strict";

const { parseWebForm } = await import("../src/channels/parse.js");

test("our own snippet and flat forms (Formspree, Squarespace)", () => {
  const a = parseWebForm({ submissionId: "f1", fields: { Name: "Tom Hill", Email: "Tom@Example.com", Phone: "07700 900777", Message: "Need a quote" } });
  assert.deepEqual([a.channelMessageId, a.from.name, a.from.email, a.from.phone, a.text], ["f1", "Tom Hill", "tom@example.com", "+447700900777", "Need a quote"]);
  const b = parseWebForm({ name: "Ann Lee", email: "ann@example.com", "How can we help?": "Kitchen tiling", _gotcha: "" });
  assert.deepEqual([b.from.name, b.text], ["Ann Lee", "Kitchen tiling"]);
});

test("Wix: data wrapper, field: keys, first and last name, contact object", () => {
  const m = parseWebForm({ data: {
    submission_id: "wix-123", submission_time: "2026-12-07T09:30:00Z", form_name: "Contact us",
    "field:first_name_7c1a": "Jo", "field:last_name_2b9f": "Smith", "field:email_5d3e": "jo@example.com",
    "field:message_8e2d": "Do you cover BS9?", contact: { phones: [{ phone: "07700900123" }] },
  } });
  assert.equal(m.channelMessageId, "wix-123");
  assert.equal(m.receivedAt, "2026-12-07T09:30:00.000Z");
  assert.equal(m.from.name, "Jo Smith");
  assert.equal(m.from.email, "jo@example.com");
  assert.equal(m.from.phone, "+447700900123");
  assert.equal(m.text, "Do you cover BS9?");
  assert.ok(!("form name" in (m.structured ?? {})), "submission details aren't kept as answers");
});

test("label/value lists (Zapier, Shopify Flow, Typeform-style) and nested names", () => {
  const m = parseWebForm({ id: "sub-9", submissions: [
    { label: "Your name", value: "Kit Brown" }, { label: "Email address", value: "kit@example.com" },
    { label: "Services", value: ["Boiler service", "Radiators"] }, { label: "Details", value: "Before Christmas please" },
  ] });
  assert.deepEqual([m.channelMessageId, m.from.name, m.from.email, m.text], ["sub-9", "Kit Brown", "kit@example.com", "Before Christmas please"]);
  assert.equal(m.structured?.Services, "Boiler service, Radiators");
  const n = parseWebForm({ contact: { name: { first: "Sam", last: "Lee" }, email: "sam@example.com" }, message: "Hello" });
  assert.equal(n.from.name, "Sam Lee");
});
