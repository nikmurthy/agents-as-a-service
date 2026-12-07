import { BookingSystemError, http, USER_AGENT, type BookingSystemClient, type BookingCreds } from "./booking.js";

// Halaxy: needs Halaxy's paid API access. The practice gets a client ID and secret from Halaxy, plus the IDs of the
// practice (Organization), the practitioner (PractitionerRole) and the fee to charge (ChargeItemDefinition).
// FHIR R4. UK and EU practices use eu-api.halaxy.com. Docs: https://developers.halaxy.com

const host = (region?: string) => region === "au" ? "https://au-api.halaxy.com/main" : "https://eu-api.halaxy.com/main";
const tokens = new Map<string, { token: string; until: number }>();

async function token(creds: BookingCreds): Promise<string> {
  const k = `${creds.region}:${creds.clientId}`;
  const t = tokens.get(k);
  if (t && t.until > Date.now() + 30_000) return t.token;
  const r = await http(`${host(creds.region)}/oauth/token`, {
    what: "Halaxy", method: "POST",
    headers: { Accept: "application/fhir+json", "Content-Type": "application/json", "User-Agent": USER_AGENT },
    body: JSON.stringify({ grant_type: "client_credentials", client_id: creds.clientId, client_secret: creds.clientSecret }),
  });
  // Halaxy's docs say tokens last 15 minutes; refresh well before.
  tokens.set(k, { token: r.access_token, until: Date.now() + Math.min(Number(r.expires_in) || 900, 900) * 1000 });
  return r.access_token;
}
async function call(creds: BookingCreds, path: string, init: RequestInit = {}) {
  return http(`${host(creds.region)}${path}`, {
    ...init, what: "Halaxy",
    headers: { Authorization: `Bearer ${await token(creds)}`, Accept: "application/fhir+json", "Content-Type": "application/fhir+json", "User-Agent": USER_AGENT, ...(init.headers ?? {}) },
  });
}
const ref = (creds: BookingCreds, type: string, id: string) => ({ reference: `${host(creds.region)}/${type}/${id}`, type });

export const halaxy: BookingSystemClient = {
  async connect(creds, opts) {
    for (const f of ["clientId", "clientSecret"]) if (!creds[f]) throw new BookingSystemError("Enter the client ID and secret from Halaxy.");
    for (const f of ["organizationId", "practitionerRoleId", "chargeItemDefinitionId"]) if (!opts[f]) throw new BookingSystemError("Enter the practice, practitioner and fee IDs from Halaxy.");
    const role = await call(creds, `/PractitionerRole/${encodeURIComponent(opts.practitionerRoleId!)}`);
    const who = role?.practitioner?.display ?? `practitioner ${opts.practitionerRoleId}`;
    return {
      account: `Halaxy – ${who}`, externalId: `${creds.region ?? "eu"}:${opts.organizationId}:${opts.practitionerRoleId}`,
      organizationId: opts.organizationId, practitionerRoleId: opts.practitionerRoleId, chargeItemDefinitionId: opts.chargeItemDefinitionId,
      types: [], anyLength: true,
    };
  },

  async availableTimes(creds, cfg, a) {
    const q = new URLSearchParams({ start: a.fromIso, end: a.toIso, duration: String(a.durationMinutes), "practitioner-role": String(cfg.practitionerRoleId), _sort: "start" });
    const r = await call(creds, `/Appointment/$find?${q}`);
    return (r?.entry ?? []).map((e: any) => e.resource?.start).filter(Boolean).map((s: string) => new Date(s).toISOString()).sort();
  },

  async book(creds, cfg, a) {
    let patientId: string | undefined;
    if (a.person.email) {
      const found = await call(creds, `/Patient?email=${encodeURIComponent(a.person.email)}`).catch(() => undefined);
      patientId = found?.entry?.[0]?.resource?.id;
    }
    if (!patientId) {
      const telecom = [
        ...(a.person.email ? [{ system: "email", value: a.person.email, use: "home" }] : []),
        ...(a.person.phone ? [{ system: "phone", value: a.person.phone, use: "mobile" }] : []),
      ];
      const p = await call(creds, "/Patient", { method: "POST", body: JSON.stringify({
        resourceType: "Patient", name: [{ use: "official", family: a.person.lastName, given: [a.person.firstName] }], telecom,
        managingOrganization: ref(creds, "Organization", String(cfg.organizationId)),
      }) });
      patientId = String(p.id);
    }
    const minutes = Math.round((Date.parse(a.endIso) - Date.parse(a.startIso)) / 60_000);
    const appt = await call(creds, "/Appointment/$book", { method: "POST", body: JSON.stringify({
      resourceType: "Parameters",
      parameter: [
        { name: "appt-resource", resource: { resourceType: "Appointment", start: a.startIso, end: a.endIso, minutesDuration: minutes,
          participant: [{ actor: ref(creds, "PractitionerRole", String(cfg.practitionerRoleId)) }] } },
        { name: "patient-id", valueReference: ref(creds, "Patient", patientId) },
        { name: "location-type", valueCode: "clinic" },
        { name: "status", valueCode: "booked" },
        { name: "charge-item-definition-id", valueReference: ref(creds, "ChargeItemDefinition", String(cfg.chargeItemDefinitionId)) },
        { name: "fail-on-double-booking", valueBoolean: true },
      ],
    }) });
    return { id: `${appt.id}|${patientId}` };   // cancelling needs the patient too
  },

  async cancel(creds, _cfg, id) {
    const [apptId, patientId] = id.split("|");
    await call(creds, `/Appointment/${apptId}`, {
      method: "PATCH", headers: { "Content-Type": "application/merge-patch+json" },
      body: JSON.stringify({ resourceType: "Appointment", participant: [{ actor: ref(creds, "Patient", patientId),
        modifierExtension: [{ url: "https://terminology.halaxy.com/StructureDefinition/appointment-participant-status",
          valueCoding: { system: `${host(creds.region).replace("/main", "")}/presets/CodeSystem/appointment-participant-status`, code: "cancelled (no charge)", display: "cancelled (no charge)" } }] }] }),
    });
  },
};
