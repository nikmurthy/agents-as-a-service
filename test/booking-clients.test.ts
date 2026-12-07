// The real Cliniko, Halaxy, Calendly, Jobber and Workable clients, against a recorded fetch (no network, no database).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";

process.env.JOBBER_CLIENT_ID = "jid";
process.env.JOBBER_CLIENT_SECRET = "jsecret";
process.env.MICROSOFT_CLIENT_ID = "mid";
process.env.MICROSOFT_CLIENT_SECRET = "msecret";

const { cliniko } = await import("../src/integrations/cliniko.js");
const { halaxy } = await import("../src/integrations/halaxy.js");
const { calendly } = await import("../src/integrations/calendly.js");
const { jobberApi } = await import("../src/integrations/jobber.js");
const { workableApi } = await import("../src/integrations/workable.js");
const { pickType, splitName, windows } = await import("../src/integrations/booking.js");
const { microsoftGraph } = await import("../src/integrations/microsoft.js");
const { parseOutlook, parseDmWebhook } = await import("../src/channels/parse.js");
const { metaDm } = await import("../src/integrations/meta-dm.js");

type Call = { url: string; method: string; headers: Record<string, string>; body?: any };
const realFetch = globalThis.fetch;
function stub(reply: (c: Call) => unknown) {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: any, init: any = {}) => {
    const c: Call = { url: String(url), method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body ? (String(init.body).startsWith("{") ? JSON.parse(init.body) : String(init.body)) : undefined };
    calls.push(c);
    const r = reply(c);
    if (r instanceof Response) return r;
    return new Response(r === undefined ? null : JSON.stringify(r), { status: r === undefined ? 204 : 200 });
  }) as any;
  return calls;
}
afterEach(() => { globalThis.fetch = realFetch; });

test("helpers: names, 7-day windows, picking an appointment type", () => {
  assert.deepEqual(splitName("Mary Ann Jones"), { firstName: "Mary Ann", lastName: "Jones" });
  assert.deepEqual(splitName("Jo"), { firstName: "Jo", lastName: "Unknown" });
  assert.equal(windows("2026-12-01T00:00:00.000Z", "2026-12-15T00:00:00.000Z").length, 2);
  const cfg = { account: "", externalId: "", types: [{ id: "a", name: "Initial consultation", durationMinutes: 60 }, { id: "b", name: "Follow-up", durationMinutes: 30 }] };
  assert.equal(pickType(cfg, 30)?.id, "b");
  assert.equal(pickType(cfg, 45, "Initial consultation (online)")?.id, "a", "name first");
  assert.equal(pickType(cfg, 45), undefined);
  assert.deepEqual(pickType({ ...cfg, anyLength: true }, 45), { id: "45", name: "Appointment", durationMinutes: 45 });
});

test("Cliniko: the key's shard picks the server; one practitioner is chosen for you; several must be named", async () => {
  await assert.rejects(cliniko.connect({ apiKey: "nokeyshard" }, {}), /doesn't look like a Cliniko API key/);
  let pracs = [{ id: 7, first_name: "Jo", last_name: "Smith" }];
  const calls = stub((c) => c.url.endsWith("/businesses") ? { businesses: [{ id: 3, business_name: "Jo Physio" }] }
    : c.url.endsWith("/practitioners") ? { practitioners: pracs }
    : { appointment_types: [{ id: 11, name: "Initial", duration_in_minutes: 60 }, { id: 12, name: "Old", duration_in_minutes: 30, archived_at: "2025-01-01" }] });
  const cfg = await cliniko.connect({ apiKey: "abc-uk2" }, {});
  assert.equal(calls[0].url, "https://api.uk2.cliniko.com/v1/businesses");
  assert.equal(calls[0].headers.Authorization, "Basic " + Buffer.from("abc-uk2:").toString("base64"));
  assert.match(calls[0].headers["User-Agent"], /HeyWorkBot/);
  assert.deepEqual(cfg.types, [{ id: "11", name: "Initial", durationMinutes: 60 }], "archived types left out");
  assert.equal(cfg.externalId, "uk2:3:7");

  pracs = [...pracs, { id: 8, first_name: "Al", last_name: "Day" }];
  await assert.rejects(cliniko.connect({ apiKey: "abc-uk2" }, {}), /more than one practitioner.*Al Day \(ID 8\)/);
  assert.equal((await cliniko.connect({ apiKey: "abc-uk2" }, { practitionerId: "8" })).practitionerId, "8");
});

test("Cliniko: times in 7-day pages, finds or adds the patient, books and cancels", async () => {
  const cfg = { account: "", externalId: "", businessId: "3", practitionerId: "7", types: [] };
  let calls = stub(() => ({ available_times: [{ appointment_start: "2026-12-08T10:00:00Z" }] }));
  const times = await cliniko.availableTimes({ apiKey: "abc-uk2" }, cfg, { typeId: "11", durationMinutes: 60, fromIso: "2026-12-07T00:00:00.000Z", toIso: "2026-12-21T00:00:00.000Z" });
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /\/businesses\/3\/practitioners\/7\/appointment_types\/11\/available_times\?from=2026-12-07&to=2026-12-13/);
  assert.deepEqual(times, ["2026-12-08T10:00:00.000Z"]);

  calls = stub((c) => c.url.includes("/patients?") ? { patients: [] } : c.url.endsWith("/patients") ? { id: 99 } : { id: 555 });
  const r = await cliniko.book({ apiKey: "abc-uk2" }, cfg, { typeId: "11", startIso: "2026-12-08T10:00:00.000Z", endIso: "2026-12-08T11:00:00.000Z", timezone: "Europe/London",
    person: { firstName: "Kit", lastName: "Brown", email: "kit@example.com", phone: "+447700900111" } });
  assert.equal(r.id, "555");
  assert.match(decodeURIComponent(calls[0].url), /patients\?q\[\]=email:=kit@example.com/);
  assert.deepEqual(calls[1].body.patient_phone_numbers, [{ phone_type: "Mobile", number: "+447700900111" }]);
  assert.deepEqual({ ...calls[2].body, notes: undefined }, { appointment_type_id: "11", business_id: "3", practitioner_id: "7", patient_id: "99",
    starts_at: "2026-12-08T10:00:00.000Z", ends_at: "2026-12-08T11:00:00.000Z", notes: undefined });

  calls = stub(() => undefined);
  await cliniko.cancel({ apiKey: "abc-uk2" }, cfg, "555");
  assert.equal(calls[0].method, "PATCH");
  assert.match(calls[0].url, /individual_appointments\/555\/cancel$/);
  assert.equal(calls[0].body.cancellation_reason, 50);

  stub(() => new Response("nope", { status: 401 }));
  await assert.rejects(cliniko.cancel({ apiKey: "abc-uk2" }, cfg, "1"), /Cliniko didn't accept the key/);
});

test("Halaxy: EU server, token, $find, $book as FHIR Parameters, cancel with the patient", async () => {
  const creds = { clientId: "cid", clientSecret: "cs", region: "eu" };
  const cfg = { account: "", externalId: "", types: [], anyLength: true, organizationId: "ORG1", practitionerRoleId: "PR-1", chargeItemDefinitionId: "CID-1" };
  const calls = stub((c) => c.url.endsWith("/oauth/token") ? { access_token: "tok", expires_in: 900 }
    : c.url.includes("$find") ? { entry: [{ resource: { start: "2026-12-08T10:00:00+00:00" } }] }
    : c.url.includes("/Patient?") ? { entry: [] }
    : c.url.endsWith("/Patient") ? { id: "PAT9" } : { id: "APPT1" });
  const times = await halaxy.availableTimes(creds, cfg, { typeId: "60", durationMinutes: 60, fromIso: "2026-12-07T00:00:00.000Z", toIso: "2026-12-21T00:00:00.000Z" });
  assert.deepEqual(times, ["2026-12-08T10:00:00.000Z"]);
  assert.equal(calls[0].url, "https://eu-api.halaxy.com/main/oauth/token");
  assert.equal(calls[0].body.grant_type, "client_credentials");
  assert.match(calls[1].url, /\/main\/Appointment\/\$find\?start=.*duration=60&practitioner-role=PR-1/);
  assert.equal(calls[1].headers.Authorization, "Bearer tok");

  const r = await halaxy.book(creds, cfg, { typeId: "60", startIso: "2026-12-08T10:00:00.000Z", endIso: "2026-12-08T11:00:00.000Z", timezone: "Europe/London",
    person: { firstName: "Kit", lastName: "Brown", email: "kit@example.com" } });
  assert.equal(r.id, "APPT1|PAT9");
  const book = calls.find((c) => c.url.endsWith("$book"))!;
  const p = Object.fromEntries(book.body.parameter.map((x: any) => [x.name, x]));
  assert.equal(book.body.resourceType, "Parameters");
  assert.equal(p["appt-resource"].resource.minutesDuration, 60);
  assert.equal(p["patient-id"].valueReference.reference, "https://eu-api.halaxy.com/main/Patient/PAT9");
  assert.equal(p["charge-item-definition-id"].valueReference.reference, "https://eu-api.halaxy.com/main/ChargeItemDefinition/CID-1");
  assert.equal(p.status.valueCode, "booked");

  await halaxy.cancel(creds, cfg, "APPT1|PAT9");
  const cancel = calls.at(-1)!;
  assert.equal(cancel.method, "PATCH");
  assert.equal(cancel.url, "https://eu-api.halaxy.com/main/Appointment/APPT1");
  assert.equal(cancel.headers["Content-Type"], "application/merge-patch+json");
  assert.equal(cancel.body.participant[0].modifierExtension[0].valueCoding.code, "cancelled (no charge)");
});

test("Calendly: event types, available times, booking needs an email, cancel", async () => {
  const calls = stub((c) => c.url.endsWith("/users/me") ? { resource: { uri: "https://api.calendly.com/users/U1", name: "Jo", timezone: "Europe/London" } }
    : c.url.includes("/event_types?") ? { collection: [{ uri: "https://api.calendly.com/event_types/E1", name: "Chat", duration: 30, active: true }] }
    : c.url.includes("event_type_available_times") ? { collection: [{ status: "available", start_time: "2030-01-08T10:00:00Z" }] }
    : c.url.endsWith("/invitees") ? { resource: { event: "https://api.calendly.com/scheduled_events/EV9" } } : undefined);
  const cfg = await calendly.connect({ token: "pat" }, {});
  assert.deepEqual(cfg.types, [{ id: "https://api.calendly.com/event_types/E1", name: "Chat", durationMinutes: 30 }]);
  assert.equal(calls[0].headers.Authorization, "Bearer pat");
  const t = await calendly.availableTimes({ token: "pat" }, cfg, { typeId: cfg.types[0].id, durationMinutes: 30, fromIso: "2030-01-07T00:00:00.000Z", toIso: "2030-01-10T00:00:00.000Z" });
  assert.deepEqual(t, ["2030-01-08T10:00:00.000Z"]);
  const person = { firstName: "Kit", lastName: "Brown" };
  await assert.rejects(calendly.book({ token: "pat" }, cfg, { typeId: "x", startIso: "2030-01-08T10:00:00.000Z", endIso: "", timezone: "Europe/London", person }), /needs the customer's email/);
  const r = await calendly.book({ token: "pat" }, cfg, { typeId: cfg.types[0].id, startIso: "2030-01-08T10:00:00.000Z", endIso: "", timezone: "Europe/London", person: { ...person, email: "kit@example.com" } });
  assert.equal(r.id, "EV9");
  assert.deepEqual(calls.find((c) => c.url.endsWith("/invitees"))!.body.invitee, { name: "Kit Brown", email: "kit@example.com", timezone: "Europe/London" });
  await calendly.cancel({ token: "pat" }, cfg, "EV9");
  assert.equal(calls.at(-1)!.url, "https://api.calendly.com/scheduled_events/EV9/cancellation");
});

test("Jobber and Workable: sign-in link, client + request over GraphQL, candidate on a job", async () => {
  assert.match(jobberApi.authUrl("st", "https://x.example/cb"), /^https:\/\/api\.getjobber\.com\/api\/oauth\/authorize\?response_type=code&client_id=jid/);
  let calls = stub((c) => c.url.endsWith("/oauth/token") ? { access_token: "a", refresh_token: "r" }
    : String(c.body?.query).includes("clientCreate") ? { data: { clientCreate: { client: { id: "C1" }, userErrors: [] } } }
    : { data: { requestCreate: { request: { id: "R1" }, userErrors: [] } } });
  const tok = await jobberApi.exchangeCode("code", "https://x.example/cb");
  assert.equal(tok.refresh_token, "r");
  assert.match(String(calls[0].body), /grant_type=authorization_code/);
  assert.equal((await jobberApi.createClient("a", { firstName: "Kit", lastName: "Brown", phone: "+447700900111" })).id, "C1");
  assert.deepEqual(calls[1].body.variables.input.phones, [{ description: "MAIN", primary: true, number: "+447700900111" }]);
  assert.ok(calls[1].headers["X-JOBBER-GRAPHQL-VERSION"]);
  assert.equal((await jobberApi.createRequest("a", "C1", "New enquiry")).id, "R1");

  stub(() => ({ data: { clientCreate: { client: null, userErrors: [{ message: "Name can't be blank" }] } } }));
  await assert.rejects(jobberApi.createClient("a", { firstName: "", lastName: "" }), /Jobber: Name can't be blank/);

  calls = stub((c) => c.url.includes("/jobs?") ? { jobs: [{ shortcode: "CARE1", title: "Care assistant" }] } : { candidate: { id: "K1" } });
  assert.deepEqual(await workableApi.jobs({ subdomain: "rae", token: "t" }), [{ shortcode: "CARE1", title: "Care assistant" }]);
  assert.equal(calls[0].url, "https://rae.workable.com/spi/v3/jobs?state=published&limit=100");
  assert.equal((await workableApi.addCandidate({ subdomain: "rae", token: "t" }, "CARE1", { firstName: "Max", lastName: "Ray", email: "m@example.com" })).id, "K1");
  assert.equal(calls[1].body.sourced, true);
  assert.equal(calls[1].body.candidate.email, "m@example.com");
  await assert.rejects(workableApi.jobs({ subdomain: "bad.host/x", token: "t" }), /part before \.workable\.com/);
});

test("Microsoft Graph: sign-in scopes, inbox from now then by delta, busy times, events, replies", async () => {
  const auth = new URL(microsoftGraph.authUrl("st", "https://x.example/cb"));
  assert.equal(auth.origin + auth.pathname, "https://login.microsoftonline.com/common/oauth2/v2.0/authorize");
  assert.match(auth.searchParams.get("scope")!, /offline_access.*Mail\.Read Mail\.Send Calendars\.ReadWrite/);

  let calls = stub((c) => c.url.includes("/delta?") ? { value: [{ id: "old" }], "@odata.nextLink": "https://graph.microsoft.com/v1.0/next1" }
    : c.url.endsWith("next1") ? { value: [{ id: "old2" }], "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-A" }
    : { value: [{ id: "m1", receivedDateTime: "2026-12-07T10:00:00Z" }, { id: "gone", "@removed": {} }, { id: "d", isDraft: true }], "@odata.deltaLink": "https://graph.microsoft.com/v1.0/delta-B" });
  const first = await microsoftGraph.inboxDelta("tok");
  assert.deepEqual(first, { messages: [], deltaLink: "https://graph.microsoft.com/v1.0/delta-A" }, "first run: nothing imported");
  assert.match(calls[0].url, /mailFolders\/inbox\/messages\/delta\?.*\$filter=receivedDateTime\+ge\+/);
  assert.match(calls[0].headers.Prefer, /body-content-type="text"/);
  const next = await microsoftGraph.inboxDelta("tok", first.deltaLink);
  assert.deepEqual(next.messages.map((m) => m.id), ["m1"], "removed and draft messages left out");

  calls = stub(() => ({ value: [
    { start: { dateTime: "2026-12-08T10:00:00.0000000" }, end: { dateTime: "2026-12-08T11:00:00.0000000" }, showAs: "busy" },
    { start: { dateTime: "2026-12-08T12:00:00" }, end: { dateTime: "2026-12-08T13:00:00" }, showAs: "free" },
    { start: { dateTime: "2026-12-08T14:00:00" }, end: { dateTime: "2026-12-08T15:00:00" }, showAs: "busy", isCancelled: true },
  ] }));
  assert.deepEqual(await microsoftGraph.busy("tok", "2026-12-08T00:00:00.000Z", "2026-12-09T00:00:00.000Z"),
    [{ start: "2026-12-08T10:00:00.000Z", end: "2026-12-08T11:00:00.000Z" }]);
  assert.match(calls[0].headers.Prefer, /outlook\.timezone="UTC"/);

  calls = stub((c) => c.method === "POST" && c.url.endsWith("/me/events") ? { id: "EV1" } : undefined);
  const ev = await microsoftGraph.insertEvent("tok", { summary: "HELD: Consultation", start: { dateTime: "2026-12-08T10:00:00", timeZone: "Europe/London" },
    end: { dateTime: "2026-12-08T11:00:00", timeZone: "Europe/London" }, status: "tentative", extendedProperties: { private: { holdId: "h" } } });
  assert.equal(ev.id, "EV1");
  assert.deepEqual(calls[0].body, { subject: "HELD: Consultation", start: { dateTime: "2026-12-08T10:00:00", timeZone: "Europe/London" },
    end: { dateTime: "2026-12-08T11:00:00", timeZone: "Europe/London" }, showAs: "tentative" });
  await microsoftGraph.patchEvent("tok", "EV1", { summary: "Consultation – Kit", status: "confirmed" });
  assert.deepEqual(calls[1].body, { subject: "Consultation – Kit", showAs: "busy" });
  await microsoftGraph.reply("tok", "AAMk=", "Thanks!");
  assert.equal(calls[2].url, "https://graph.microsoft.com/v1.0/me/messages/AAMk%3D/reply");
  assert.deepEqual(calls[2].body, { comment: "Thanks!" });
  await microsoftGraph.send("tok", { to: "sam@example.com", subject: "Your enquiry", body: "Hi" });
  assert.equal(calls[3].body.message.toRecipients[0].emailAddress.address, "sam@example.com");
});

test("an Outlook email is read like a Gmail one: thread kept, quoted reply cut, Checkatrade spotted", () => {
  const m = parseOutlook({ id: "AAMk1", conversationId: "C1", internetMessageId: "<x@y>", subject: "Quote", receivedDateTime: "2026-12-07T10:00:00Z",
    from: { emailAddress: { name: "Kit Brown", address: "Kit@Example.com" } }, body: { contentType: "text", content: "Hi, call me on 07700 900123\n\nOn Mon, Jo wrote:\n> old" } }, { checkatradeSenders: [] })!;
  assert.equal(m.channel, "email");
  assert.equal(m.channelMessageId, "outlook:AAMk1");
  assert.deepEqual(m.email, { threadId: "C1", messageId: "<x@y>", providerId: "AAMk1" });
  assert.deepEqual(m.from, { name: "Kit Brown", email: "kit@example.com", phone: "+447700900123" });
  assert.equal(m.text, "Hi, call me on 07700 900123");
  const ct = parseOutlook({ id: "AAMk2", subject: "Newsletter", receivedDateTime: "2026-12-07T10:00:00Z", from: { emailAddress: { address: "news@checkatrade.com" } },
    body: { contentType: "text", content: "Our monthly newsletter" } }, { checkatradeSenders: [] });
  assert.equal(ct, null, "a Checkatrade email that isn't a lead");
});

test("Messenger and Instagram: webhooks read, echoes and empty events skipped, replies sent through the Page", async () => {
  const items = parseDmWebhook({ object: "page", entry: [{ id: "P1", messaging: [
    { sender: { id: "U1" }, recipient: { id: "P1" }, timestamp: 1765100000000, message: { mid: "m1", text: "Hi" } },
    { sender: { id: "P1" }, recipient: { id: "U1" }, timestamp: 1765100000000, message: { mid: "m2", text: "echo", is_echo: true } },
    { sender: { id: "U1" }, recipient: { id: "P1" }, timestamp: 1765100000000, read: { watermark: 1 } },
    { sender: { id: "U2" }, recipient: { id: "P1" }, timestamp: 1765100000000, message: { mid: "m3", attachments: [{ type: "image", payload: { url: "https://cdn.example/x.jpg" } }] } },
  ] }] });
  assert.deepEqual(items.map((i) => [i.kind, i.senderId, i.id]), [["facebook", "U1", "m1"], ["facebook", "U2", "m3"]]);
  assert.deepEqual(items[1].attachments, [{ url: "https://cdn.example/x.jpg", kind: "image" }]);
  assert.equal(parseDmWebhook({ object: "instagram", entry: [{ id: "IG1", messaging: [{ sender: { id: "U3" }, message: { mid: "i1", text: "hey" } }] }] })[0].kind, "instagram");
  assert.deepEqual(parseDmWebhook({ object: "whatsapp_business_account", entry: [] }), []);

  const calls = stub((c) => c.url.includes("subscribed_apps") ? { success: true } : c.url.endsWith("/messages") ? { recipient_id: "U1", message_id: "mid.9" }
    : { id: "P1", name: "Jo's Studio", instagram_business_account: { id: "IG1", username: "jostudio" } });
  assert.deepEqual(await metaDm.pageInfo("P1", "tok"), { id: "P1", name: "Jo's Studio", instagram: { id: "IG1", username: "jostudio" } });
  await metaDm.subscribe("P1", "tok");
  assert.match(calls[1].url, /\/P1\/subscribed_apps\?subscribed_fields=messages$/);
  assert.equal((await metaDm.send({ pageId: "P1", pageToken: "tok" }, "instagram", "U1", "Thanks!")).id, "mid.9");
  assert.deepEqual(calls[2].body, { recipient: { id: "U1" }, messaging_type: "RESPONSE", message: { text: "Thanks!" } });
  assert.equal(calls[2].headers.Authorization, "Bearer tok");
});
