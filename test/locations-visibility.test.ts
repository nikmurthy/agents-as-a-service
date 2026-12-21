// Locations 4/6: staff see only their own location's customers (through the API), unless the business shares them.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { SignJWT } from "jose";

process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://platform_dev:platform_dev@localhost:5432/platform_test";
process.env.DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.SIGNING_SECRET = "test-signing-secret";
process.env.AGENT_MODE = "mock";
process.env.PUBLIC_BASE_URL = "https://platform.example";
process.env.SUPABASE_JWT_SECRET = "test-jwt-secret-test-jwt-secret-test";

const { getPool, closePool, withTenant, withAdmin, one } = await import("../src/db.js");
const { migrate } = await import("../src/cli/migrate.js");
const { createTenant } = await import("../src/onboarding.js");
const { createLocation, listLocations } = await import("../src/tenants.js");
const { app } = await import("../src/app.js");
const { releaseQueue } = await import("../src/jobs/queue.js");

const key = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET);
const USERS = {
  owner: { sub: "00000000-0000-4000-8000-0000000000a1", email: "owner@cj.example" },
  westStaff: { sub: "00000000-0000-4000-8000-0000000000a2", email: "west@cj.example" },
  bothStaff: { sub: "00000000-0000-4000-8000-0000000000a3", email: "both@cj.example" },
  otherOwner: { sub: "00000000-0000-4000-8000-0000000000b1", email: "owner@other.example" },
  admin: { sub: "00000000-0000-4000-8000-0000000000c1", email: "nik@platform.example" },
};
async function api(who: keyof typeof USERS, method: string, path: string, body?: unknown) {
  const t = await new SignJWT({ email: USERS[who].email, aal: "aal2" }).setProtectedHeader({ alg: "HS256" }).setSubject(USERS[who].sub)
    .setAudience("authenticated").setIssuedAt().setExpirationTime("1h").sign(key);
  const res = await app.request(`/api${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${t}` }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, json: text ? JSON.parse(text) : undefined };
}

let A: string, B: string, west: string, clifton: string;
let westConv: string, cliftonConv: string, westDraft: string, cliftonDraft: string, bothId: string;

async function makeConversation(loc: string, name: string) {
  return withTenant(A, async (db) => {
    const ct = await one<any>(db, "insert into contacts (tenant_id, name) values (app_current_tenant(), $1) returning id", [name]);
    const cv = await one<any>(db, "insert into conversations (tenant_id, contact_id, last_inbound_at, location_id) values (app_current_tenant(), $1, now(), $2) returning id", [ct.id, loc]);
    await db.query("insert into messages (tenant_id, conversation_id, direction, channel, body, from_name) values (app_current_tenant(), $1, 'in', 'whatsapp', 'Can you quote?', $2)", [cv.id, name]);
    const d = await one<any>(db, "insert into drafts (tenant_id, conversation_id, reply_route, body, original_body) values (app_current_tenant(), $1, 'whatsapp', 'Hi', 'Hi') returning id", [cv.id]);
    return { conv: cv.id as string, draft: d.id as string };
  });
}

before(async () => {
  await getPool().query("drop schema if exists graphile_worker cascade; drop schema if exists public cascade; create schema public;");
  await migrate(() => {});
  A = (await createTenant({ slug: "cj-hole", name: "CJ Hole", pack: "trades", owner: { name: "Charlotte", email: USERS.owner.email } })).id;
  B = (await createTenant({ slug: "other", name: "Other", pack: "trades", owner: { name: "Olu", email: USERS.otherOwner.email } })).id;
  await withTenant(A, async (db) => {
    west = (await createLocation(db, A, "admin", { name: "Westbury Park" })).id;
    clifton = (await listLocations(db)).find((l) => l.is_default)!.id;
    await db.query("insert into tenant_members (tenant_id, name, email, role, location_id) values (app_current_tenant(), 'Wes', $1, 'staff', $2)", [USERS.westStaff.email, west]);
    bothId = (await one<any>(db, "insert into tenant_members (tenant_id, name, email, role, location_id) values (app_current_tenant(), 'Bo', $1, 'staff', $2) returning id", [USERS.bothStaff.email, west])).id;
    await db.query("insert into member_locations (tenant_id, member_id, location_id) values (app_current_tenant(), $1, $2)", [bothId, clifton]);
  });
  await withAdmin((db) => db.query("insert into platform_admins (user_id, email) values ($1, $2)", [USERS.admin.sub, USERS.admin.email]));
  const w = await makeConversation(west, "Wendy West"); westConv = w.conv; westDraft = w.draft;
  const c = await makeConversation(clifton, "Cliff Clifton"); cliftonConv = c.conv; cliftonDraft = c.draft;
});
after(async () => { await releaseQueue(); await closePool(); });

const names = (r: any) => r.json.conversations.map((x: any) => x.name).sort();

test("staff at Westbury cannot read Clifton's conversations through the API when staff see their own location", async () => {
  assert.deepEqual(names(await api("westStaff", "GET", `/businesses/${A}/conversations`)), ["Wendy West"]);
  assert.equal((await api("westStaff", "GET", `/businesses/${A}/conversations/${westConv}`)).status, 200);
  for (const [m, p] of [
    ["GET", `/conversations/${cliftonConv}`], ["GET", `/conversations/${cliftonConv}/trail`], ["GET", `/conversations/${cliftonConv}/reply`],
    ["POST", `/conversations/${cliftonConv}/done`], ["POST", `/drafts/${cliftonDraft}/approve`], ["POST", `/drafts/${cliftonDraft}/reject`],
  ] as const) {
    assert.equal((await api("westStaff", m, `/businesses/${A}${p}`, m === "POST" ? { done: true } : undefined)).status, 404, `${m} ${p}`);
  }
  const waiting = await api("westStaff", "GET", `/businesses/${A}/waiting`);
  assert.deepEqual(waiting.json.waiting.map((w: any) => w.name), ["Wendy West"]);
  assert.equal((await api("westStaff", "GET", `/businesses/${A}/conversations`)).json.needsYou, 1);
  // The Inbox badge counts what the Inbox lists: staff at Westbury see 1, not Clifton's draft as well.
  assert.equal((await api("westStaff", "GET", `/businesses/${A}`)).json.numbers.drafts_waiting, 1);
  const feed = await api("westStaff", "GET", `/businesses/${A}/feed`);
  assert.ok(feed.json.items.every((i: any) => i.conversationId !== cliftonConv));
  // And Clifton's draft was not touched by the refused attempts.
  assert.equal((await withTenant(A, (db) => one<any>(db, "select status from drafts where id = $1", [cliftonDraft]))).status, "pending_approval");
});

test("a person at two locations sees both; the owner and the HeyWorkBot team see all", async () => {
  assert.deepEqual(names(await api("bothStaff", "GET", `/businesses/${A}/conversations`)), ["Cliff Clifton", "Wendy West"]);
  assert.deepEqual(names(await api("owner", "GET", `/businesses/${A}/conversations`)), ["Cliff Clifton", "Wendy West"]);
  assert.deepEqual(names(await api("admin", "GET", `/businesses/${A}/conversations`)), ["Cliff Clifton", "Wendy West"]);
  const locs = await api("westStaff", "GET", `/businesses/${A}/locations`);
  assert.deepEqual(locs.json.locations.map((l: any) => l.name), ["Westbury Park"], "staff see their own location's name");
  assert.equal((await api("owner", "GET", `/businesses/${A}/locations`)).json.locations.length, 2);
});

test("with all_locations, staff see every location; only the HeyWorkBot team can change the setting", async () => {
  assert.equal((await api("owner", "PUT", `/businesses/${A}/staff-visibility`, { value: "all_locations" })).status, 403);
  assert.equal((await api("westStaff", "PUT", `/businesses/${A}/staff-visibility`, { value: "all_locations" })).status, 403);
  assert.equal((await api("admin", "PUT", `/businesses/${A}/staff-visibility`, { value: "all_locations" })).status, 200);
  assert.deepEqual(names(await api("westStaff", "GET", `/businesses/${A}/conversations`)), ["Cliff Clifton", "Wendy West"]);
  assert.equal((await api("westStaff", "GET", `/businesses/${A}/conversations/${cliftonConv}`)).status, 200);
  assert.equal((await api("admin", "PUT", `/businesses/${A}/staff-visibility`, { value: "own_location" })).status, 200);
  assert.equal((await api("westStaff", "GET", `/businesses/${A}/conversations/${cliftonConv}`)).status, 404);
  const a = await withAdmin((db) => one<any>(db, "select detail from audit_log where action = 'business.staff_visibility_changed' order by id desc limit 1"));
  assert.equal(a.detail.value, "own_location");
});

test("the owner can attach people to locations, and another business can't see or use them", async () => {
  const members = await api("owner", "GET", `/businesses/${A}/members`);
  const wes = members.json.members.find((m: any) => m.name === "Wes");
  assert.deepEqual(wes.locationIds, [west]);
  const put = await api("owner", "PUT", `/businesses/${A}/members/${wes.id}`, { name: "Wes", email: USERS.westStaff.email, role: "staff", isApprover: true, locationIds: [west, clifton] });
  assert.equal(put.status, 200);
  assert.deepEqual(names(await api("westStaff", "GET", `/businesses/${A}/conversations`)), ["Cliff Clifton", "Wendy West"]);
  assert.equal((await api("owner", "PUT", `/businesses/${A}/members/${wes.id}`, { name: "Wes", email: USERS.westStaff.email, role: "staff", isApprover: true, locationIds: [] })).status, 400);
  // Business B's owner cannot put a member of B into A's location.
  const bm = (await api("otherOwner", "GET", `/businesses/${B}/members`)).json.members[0];
  assert.equal((await api("otherOwner", "PUT", `/businesses/${B}/members/${bm.id}`, { name: "Olu", email: USERS.otherOwner.email, role: "owner", isApprover: true, locationIds: [west] })).status, 400);
  assert.equal((await api("otherOwner", "GET", `/businesses/${A}/conversations`)).status, 404);
});
