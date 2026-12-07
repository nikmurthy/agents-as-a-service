import { BookingSystemError, http, USER_AGENT, windows, type BookingSystemClient } from "./booking.js";

// Calendly: the owner makes a personal access token (Integrations → API and webhooks). Reading free times works on
// any plan; making the booking for the customer (the Scheduling API) needs a paid Calendly plan.
// Calendly needs the customer's email address to book. Docs: https://developer.calendly.com

const API = "https://api.calendly.com";
const call = (token: string, path: string, init: RequestInit = {}) => http(path.startsWith("http") ? path : API + path, {
  ...init, what: "Calendly",
  headers: { Authorization: `Bearer ${token.trim()}`, "Content-Type": "application/json", "User-Agent": USER_AGENT },
});

export const calendly: BookingSystemClient = {
  async connect(creds) {
    if (!creds.token) throw new BookingSystemError("Paste a Calendly personal access token.");
    const me = (await call(creds.token, "/users/me")).resource;
    const types = ((await call(creds.token, `/event_types?user=${encodeURIComponent(me.uri)}&active=true&count=100`)).collection ?? [])
      .filter((t: any) => t.active !== false && t.kind !== "group")
      .map((t: any) => ({ id: String(t.uri), name: String(t.name), durationMinutes: Number(t.duration) }));
    if (!types.length) throw new BookingSystemError("This Calendly account has no active event types.");
    return { account: `Calendly – ${me.name}`, externalId: String(me.uri), timezone: me.timezone, types };
  },

  async availableTimes(creds, _cfg, a) {
    const out: string[] = [];
    // Calendly only answers for the future, a week at a time.
    const from = new Date(Math.max(Date.parse(a.fromIso), Date.now() + 60_000)).toISOString();
    for (const [s, e] of windows(from, a.toIso, 7)) {
      const r = await call(creds.token, `/event_type_available_times?event_type=${encodeURIComponent(a.typeId)}&start_time=${s}&end_time=${e}`);
      for (const t of r?.collection ?? []) if (t.status === "available") out.push(new Date(t.start_time).toISOString());
    }
    return out.sort();
  },

  async book(creds, _cfg, a) {
    if (!a.person.email) throw new BookingSystemError("Calendly needs the customer's email address to book, and we don't have one.");
    const r = await call(creds.token, "/invitees", { method: "POST", body: JSON.stringify({
      event_type: a.typeId, start_time: a.startIso,
      invitee: { name: `${a.person.firstName} ${a.person.lastName}`.replace(/ Unknown$/, ""), email: a.person.email, timezone: a.timezone },
    }) });
    const event = String(r?.resource?.event ?? "");
    if (!event) throw new BookingSystemError("Calendly didn't confirm the booking.");
    return { id: event.split("/").pop()! };
  },

  async cancel(creds, _cfg, id) {
    await call(creds.token, `/scheduled_events/${id}/cancellation`, { method: "POST", body: JSON.stringify({ reason: "Cancelled via HeyWorkBot" }) });
  },
};
