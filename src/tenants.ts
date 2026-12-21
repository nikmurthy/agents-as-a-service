import type { Db } from "./db.js";
import { one, many } from "./db.js";
import { audit } from "./audit.js";
import type { Location, Tenant } from "./types.js";

export async function loadTenant(db: Db, tenantId: string): Promise<Tenant> {
  const t = await one<Tenant>(db, "select id, slug, name, pack, settings, status from tenants where id = $1", [tenantId]);
  if (!t) throw new Error(`Tenant ${tenantId} not found`);
  return t;
}

export async function useCaseEnabled(db: Db, useCase: string): Promise<boolean> {
  return !!(await one(db, "select 1 from tenant_use_cases where use_case = $1 and enabled", [useCase]));
}

const COLS = "id, name, slug, timezone, active, is_default, settings, monthly_cap";
const slugOf = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "location";

/** A business's locations, default first. */
export async function listLocations(db: Db): Promise<Location[]> {
  return many<Location>(db, `select ${COLS} from locations order by is_default desc, name`);
}

/** Adds a named branch to the business. The slug comes from the name and is made unique. */
export async function createLocation(db: Db, tenantId: string, by: string, input: { name: string; timezone?: string }): Promise<Location> {
  const name = input.name.trim();
  if (!name) throw new Error("A location needs a name");
  const base = slugOf(name);
  let slug = base;
  for (let n = 2; await one(db, "select 1 from locations where slug = $1", [slug]); n++) slug = `${base.slice(0, 36)}-${n}`;
  const loc = await one<Location>(db,
    `insert into locations (tenant_id, name, slug, timezone) values (app_current_tenant(), $1, $2, coalesce($3, 'Europe/London')) returning ${COLS}`,
    [name, slug, input.timezone ?? null]);
  await audit(db, { tenantId, actor: by, action: "location.created", entity: "location", entityId: loc!.id });
  return loc!;
}

export async function renameLocation(db: Db, tenantId: string, by: string, locationId: string, name: string): Promise<Location> {
  const n = name.trim();
  if (!n) throw new Error("A location needs a name");
  const loc = await one<Location>(db, `update locations set name = $2 where id = $1 returning ${COLS}`, [locationId, n]);
  if (!loc) throw new Error("No such location");
  await audit(db, { tenantId, actor: by, action: "location.renamed", entity: "location", entityId: loc.id });
  return loc;
}

/** Switch a location off or on. Its history stays; the main location can't be switched off. */
export async function setLocationActive(db: Db, tenantId: string, by: string, locationId: string, active: boolean): Promise<void> {
  const loc = await one<{ is_default: boolean }>(db, "select is_default from locations where id = $1", [locationId]);
  if (!loc) throw new Error("No such location");
  if (!active && loc.is_default) throw new Error("The main location can't be switched off");
  await db.query("update locations set active = $2 where id = $1", [locationId, active]);
  await audit(db, { tenantId, actor: by, action: active ? "location.switched_on" : "location.switched_off", entity: "location", entityId: locationId });
}
