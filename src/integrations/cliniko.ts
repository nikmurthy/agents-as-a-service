import { BookingSystemError, http, USER_AGENT, windows, type BookingSystemClient } from "./booking.js";

// Cliniko: the owner makes an API key in Cliniko (My info → Manage API keys). The key ends in its shard, e.g. "-uk2".
// Docs: https://docs.api.cliniko.com

function base(key: string) {
  const shard = /-([a-z]{2}\d+)$/.exec(key.trim())?.[1];
  if (!shard) throw new BookingSystemError("That doesn't look like a Cliniko API key. It should end in something like -uk2.");
  return { url: `https://api.${shard}.cliniko.com/v1`, shard };
}
function call(key: string, path: string, init: RequestInit = {}) {
  return http(base(key).url + path, {
    ...init, what: "Cliniko",
    headers: { Authorization: "Basic " + Buffer.from(`${key.trim()}:`).toString("base64"), Accept: "application/json", "Content-Type": "application/json", "User-Agent": USER_AGENT },
  });
}
const pickOne = <T extends { id: any }>(items: T[], wanted: string | undefined, what: string, label: (t: T) => string): T => {
  if (wanted) {
    const t = items.find((i) => String(i.id) === wanted);
    if (!t) throw new BookingSystemError(`Cliniko has no ${what} with ID ${wanted}.`);
    return t;
  }
  if (items.length === 1) return items[0];
  if (!items.length) throw new BookingSystemError(`Cliniko has no ${what} on this account.`);
  throw new BookingSystemError(`This Cliniko account has more than one ${what}. Choose one: ${items.map((i) => `${label(i)} (ID ${i.id})`).join(", ")}.`);
};

export const cliniko: BookingSystemClient = {
  async connect(creds, opts) {
    const key = creds.apiKey ?? "";
    const { shard } = base(key);
    const biz = pickOne((await call(key, "/businesses")).businesses ?? [], opts.businessId, "business", (b: any) => b.business_name);
    const prac = pickOne(((await call(key, "/practitioners")).practitioners ?? []).filter((p: any) => p.active !== false), opts.practitionerId, "practitioner",
      (p: any) => `${p.first_name} ${p.last_name}`);
    const types = ((await call(key, `/practitioners/${prac.id}/appointment_types?per_page=100`)).appointment_types ?? [])
      .filter((t: any) => !t.archived_at)
      .map((t: any) => ({ id: String(t.id), name: String(t.name), durationMinutes: Number(t.duration_in_minutes) }));
    if (!types.length) throw new BookingSystemError("That practitioner has no appointment types in Cliniko yet.");
    return {
      account: `${biz.business_name} – ${prac.first_name} ${prac.last_name}`.trim(),
      externalId: `${shard}:${biz.id}:${prac.id}`,
      businessId: String(biz.id), practitionerId: String(prac.id), types,
    };
  },

  async availableTimes(creds, cfg, a) {
    const out: string[] = [];
    for (const [from, to] of windows(a.fromIso, a.toIso, 7)) {
      const r = await call(creds.apiKey, `/businesses/${cfg.businessId}/practitioners/${cfg.practitionerId}/appointment_types/${a.typeId}/available_times`
        + `?from=${from.slice(0, 10)}&to=${new Date(Date.parse(to) - 1).toISOString().slice(0, 10)}&per_page=100`);
      for (const t of r?.available_times ?? []) out.push(new Date(t.appointment_start).toISOString());
    }
    return [...new Set(out)].filter((s) => s >= a.fromIso && s < a.toIso).sort();
  },

  async book(creds, cfg, a) {
    const key = creds.apiKey;
    let patientId: string | undefined;
    if (a.person.email) {
      const found = await call(key, `/patients?q[]=${encodeURIComponent(`email:=${a.person.email}`)}`);
      patientId = found?.patients?.[0]?.id != null ? String(found.patients[0].id) : undefined;
    }
    if (!patientId) {
      const p = await call(key, "/patients", { method: "POST", body: JSON.stringify({
        first_name: a.person.firstName, last_name: a.person.lastName, email: a.person.email ?? null,
        patient_phone_numbers: a.person.phone ? [{ phone_type: "Mobile", number: a.person.phone }] : [],
      }) });
      patientId = String(p.id);
    }
    const appt = await call(key, "/individual_appointments", { method: "POST", body: JSON.stringify({
      appointment_type_id: a.typeId, business_id: cfg.businessId, practitioner_id: cfg.practitionerId, patient_id: patientId,
      starts_at: a.startIso, ends_at: a.endIso, notes: "Booked by HeyWorkBot",
    }) });
    return { id: String(appt.id) };
  },

  async cancel(creds, _cfg, id) {
    await call(creds.apiKey, `/individual_appointments/${id}/cancel`, { method: "PATCH", body: JSON.stringify({ cancellation_reason: 50, cancellation_note: "Cancelled via HeyWorkBot" }) });
  },
};
