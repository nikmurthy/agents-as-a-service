import { useState, type FormEvent } from "react";
import { get, put } from "../api";
import { useBiz } from "../ctx";
import { Card, ErrorNote, Field, Loading, useAction, useLoad } from "../ui";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Settings → Locations: each location's own hours, booking link, contact numbers, calendar and monthly cap. Empty means "same as the business". */
export function LocationsCard() {
  const { id, canManage, isAdmin } = useBiz();
  const { data, error, reload } = useLoad(() => get(`/businesses/${id}/locations`), [id]);
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;
  if (data.locations.length < 2 && !isAdmin) return null;
  return (
    <>
      {data.locations.map((l: any) => <LocationForm key={l.id} bizId={id} loc={l} canEdit={canManage} onSaved={reload} />)}
      {isAdmin && <VisibilityControl bizId={id} value={data.staffVisibility} onSaved={reload} />}
    </>
  );
}

function LocationForm({ bizId, loc, canEdit, onSaved }: { bizId: string; loc: any; canEdit: boolean; onSaved: () => void }) {
  const [s, setS] = useState<any>(() => structuredClone(loc.settings ?? {}));
  const [cap, setCap] = useState<string>(loc.monthly_cap ? String(loc.monthly_cap) : "");
  const { busy, error, done, run } = useAction();
  const own = !!s.workingHours;
  const wh = s.workingHours ?? { days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" };
  const set = (k: string, v: unknown) => setS({ ...s, [k]: v === "" ? undefined : v });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const settings = Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined));
    run(async () => {
      await put(`/businesses/${bizId}/locations/${loc.id}/settings`, settings);
      await put(`/businesses/${bizId}/locations/${loc.id}/cap`, { cap: cap === "" ? null : Number(cap) });
      onSaved();
    }, "Saved.");
  };
  return (
    <Card title={`Location: ${loc.name}`}>
      <form onSubmit={submit}>
        <fieldset disabled={!canEdit || busy}>
          <p className="muted">{loc.enquiriesThisMonth} enquiries this month. Anything left empty uses your business setting.</p>
          <label className="check"><input type="checkbox" checked={own} onChange={(e) => set("workingHours", e.target.checked ? wh : undefined)} />Different opening hours here</label>
          {own && (
            <>
              <div className="days" role="group" aria-label="Working days">
                {DAYS.map((d, i) => (
                  <label key={d} className="check"><input type="checkbox" checked={wh.days.includes(i + 1)}
                    onChange={(e) => set("workingHours", { ...wh, days: e.target.checked ? [...wh.days, i + 1].sort() : wh.days.filter((x: number) => x !== i + 1) })} />{d}</label>
                ))}
              </div>
              <div className="grid two">
                <Field label="Start"><input type="time" value={wh.start} onChange={(e) => set("workingHours", { ...wh, start: e.target.value })} /></Field>
                <Field label="End"><input type="time" value={wh.end} onChange={(e) => set("workingHours", { ...wh, end: e.target.value })} /></Field>
              </div>
            </>
          )}
          <Field label="Time between offered slots (minutes)" hint="Leave empty for every 30 minutes.">
            <input type="number" min={5} max={240} value={s.slotMinutes ?? ""} onChange={(e) => set("slotMinutes", e.target.value === "" ? "" : Number(e.target.value))} /></Field>
          <Field label="Booking link"><input type="url" value={s.bookingUrl ?? ""} onChange={(e) => set("bookingUrl", e.target.value)} /></Field>
          <div className="grid two">
            <Field label="Phone number"><input value={s.phone ?? ""} onChange={(e) => set("phone", e.target.value)} /></Field>
            <Field label="WhatsApp number"><input value={s.whatsapp ?? ""} onChange={(e) => set("whatsapp", e.target.value)} /></Field>
          </div>
          <Field label="Google Calendar for this location" hint="The calendar's ID. Leave empty to use the business calendar."><input value={s.calendarId ?? ""} onChange={(e) => set("calendarId", e.target.value)} /></Field>
          <Field label="Monthly enquiry limit" hint="Optional. When this location reaches it, you're told and later enquiries are marked. Nothing is stopped, and your plan is counted across the whole business.">
            <input type="number" min={1} value={cap} onChange={(e) => setCap(e.target.value)} /></Field>
        </fieldset>
        <ErrorNote message={error} />
        {done && <p className="note good" role="status">{done}</p>}
        {canEdit && <div className="buttons"><button className="primary" disabled={busy}>{busy ? "Saving…" : `Save ${loc.name}`}</button></div>}
      </form>
    </Card>
  );
}

function VisibilityControl({ bizId, value, onSaved }: { bizId: string; value: string; onSaved: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <Card title="What staff can see" teamOnly>
      <Field label="Staff see" hint="Owners always see every location.">
        <select value={value} disabled={busy} onChange={(e) => run(async () => { await put(`/businesses/${bizId}/staff-visibility`, { value: e.target.value }); onSaved(); })}>
          <option value="own_location">Only their own location</option>
          <option value="all_locations">Every location</option>
        </select>
      </Field>
      <ErrorNote message={error} />
    </Card>
  );
}
