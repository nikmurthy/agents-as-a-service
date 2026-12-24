import { useEffect, useState, type FormEvent } from "react";
import { get, post, put } from "../api";
import { useBiz } from "../ctx";
import { Card, ErrorNote, Field, Loading, Page, useAction, useLoad } from "../ui";
import { LocationsCard } from "./Locations";
import { QuoteDaysCard } from "./QuoteDays";

const KNOWN = ["tone", "signOff", "timezone", "services", "priceGuide", "replyGuidance", "replyVia", "workingHours", "serviceArea", "escalationName",
  "spotCheckEvery", "reviewerPassScore", "checkatradeSenders", "retentionDays", "sensitiveRetentionDays", "suppliers", "materials", "quoteDays"];
const CHANNELS: [string, string][] = [["email", "Email enquiries"], ["whatsapp", "WhatsApp enquiries"], ["web_form", "Website form"], ["checkatrade", "Checkatrade"], ["sms", "Text messages"], ["facebook", "Facebook Messenger"], ["instagram", "Instagram messages"]];
const ROUTES: [string, string][] = [["whatsapp", "WhatsApp"], ["email", "Email"], ["checkatrade_message", "Checkatrade message"], ["sms", "Text"], ["phone", "Phone call"], ["facebook", "Messenger (within 24 hours)"], ["instagram", "Instagram (within 24 hours)"]];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** One list of services and prices: an older Price guide is folded into the services (no duplicates by name), and no longer saved. */
function foldPriceGuide(st: any) {
  const services: any[] = [];
  const at = new Map<string, number>();
  const key = (n: string) => String(n ?? "").trim().toLowerCase();
  for (const x of st.services ?? []) { if (at.has(key(x.name)) && key(x.name)) continue; at.set(key(x.name), services.length); services.push(x); }
  for (const g of st.priceGuide ?? []) {
    const i = at.get(key(g.item));
    if (i === undefined) { at.set(key(g.item), services.length); services.push({ name: g.item, price: g.range }); }
    else if (!services[i].price) services[i] = { ...services[i], price: g.range };
  }
  const { priceGuide, ...rest } = st;
  return { ...rest, services };
}

export function Settings() {
  const { id, canManage } = useBiz();
  const { data, error } = useLoad(() => get(`/businesses/${id}/settings`), [id]);
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;
  return <Form id={id} initial={data} canEdit={canManage} />;
}

function Form({ id, initial, canEdit }: { id: string; initial: any; canEdit: boolean }) {
  const [name, setName] = useState<string>(initial.name);
  const [s, setS] = useState<any>(() => foldPriceGuide(structuredClone(initial.settings)));
  const { busy, error, field, done, run } = useAction();
  const set = (k: string, v: unknown) => setS({ ...s, [k]: v });
  const num = (v: string) => (v === "" ? NaN : Number(v));

  // What was last saved, so the page can say "Unsaved changes" and warn before leaving with them (Dec 2026: edits were
  // lost because the save message showed at the very bottom of the page, out of sight).
  const snapshot = () => JSON.stringify({ name, s });
  const [savedAs, setSavedAs] = useState(() => JSON.stringify({ name: initial.name, s: foldPriceGuide(structuredClone(initial.settings)) }));
  const dirty = snapshot() !== savedAs;
  useEffect(() => {
    if (!dirty) return;
    const warnUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const warnLink = (e: MouseEvent) => {
      const a = (e.target as HTMLElement)?.closest?.("a[href]");
      if (a && !confirm("You have unsaved changes on this page. Leave without saving?")) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", warnUnload);
    document.addEventListener("click", warnLink, true);
    return () => { window.removeEventListener("beforeunload", warnUnload); document.removeEventListener("click", warnLink, true); };
  }, [dirty]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const settings = Object.fromEntries(Object.entries(s).filter(([k, v]) => KNOWN.includes(k) && v !== undefined));
    const at = snapshot();
    run(async () => { const r = await put(`/businesses/${id}/settings`, { name, settings }); setSavedAs(at); return r; }, "Saved.");
  };
  const wh = s.workingHours ?? { days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00" };
  const books: boolean = !!initial.books;

  return (
    <Page title="Settings">
      {!canEdit && <p className="note">You can look at these settings. Only owners can change them.</p>}
      <form onSubmit={submit}>
        <fieldset disabled={!canEdit || busy}>
          {canEdit && <FillIn id={id} s={s} setS={setS} />}
          <Card title="Business">
            <Field label="Business name"><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
            <Field label="Timezone" hint="For example Europe/London"><input value={s.timezone ?? ""} onChange={(e) => set("timezone", e.target.value)} /></Field>
            <Field label="Who gets flagged problems" hint="The name used when a reply needs a person's attention."><input value={s.escalationName ?? ""} onChange={(e) => set("escalationName", e.target.value)} /></Field>
          </Card>

          <Card title="How replies sound">
            <Field label="Tone of voice" hint="More choices, with examples, in Flows → Reply."><textarea rows={3} value={s.tone ?? ""} onChange={(e) => set("tone", e.target.value)} /></Field>
            <Field label="Sign-off"><input value={s.signOff ?? ""} onChange={(e) => set("signOff", e.target.value)} /></Field>
            <Field label="Anything else the assistant should know when replying" hint="Optional. Rules, policies, things never to say."><textarea rows={4} value={s.replyGuidance ?? ""} onChange={(e) => set("replyGuidance", e.target.value || undefined)} /></Field>
          </Card>

          <Card title="Working hours">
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
            <Field label="Areas you cover" hint="Postcode starts separated by commas, e.g. SW1, SW2, KT1. Leave empty for anywhere.">
              <input value={(s.serviceArea ?? []).join(", ")} onChange={(e) => set("serviceArea", e.target.value.split(",").map((x) => x.trim().toUpperCase()).filter(Boolean))} />
            </Field>
          </Card>

          <QuoteDaysCard value={s.quoteDays} onChange={(v) => set("quoteDays", v)} />

          <Card title="Services and prices">
            <p className="muted">What you do and what it costs. A price can be a range ("£12–£18 per m²"), "from £45" or "Free". The assistant gives prices as a guide only.</p>
            {(s.services ?? []).map((sv: any, i: number) => (
              <div key={i} className="grid three">
                <Field label="Name"><input value={sv.name} onChange={(e) => set("services", s.services.map((x: any, j: number) => (j === i ? { ...x, name: e.target.value } : x)))} /></Field>
                {(books || sv.durationMinutes != null) && <Field label="Minutes" hint={books ? "How long to book. Leave empty for an hour." : undefined}><input type="number" min={5} value={sv.durationMinutes ?? ""} onChange={(e) => set("services", s.services.map((x: any, j: number) => (j === i ? { ...x, durationMinutes: e.target.value === "" ? undefined : num(e.target.value) } : x)))} /></Field>}
                <Field label="Price or range (optional)"><input value={sv.price ?? ""} onChange={(e) => set("services", s.services.map((x: any, j: number) => (j === i ? { ...x, price: e.target.value || undefined } : x)))} /></Field>
                <button type="button" onClick={() => set("services", s.services.filter((_: any, j: number) => j !== i))}>Remove</button>
              </div>
            ))}
            <button type="button" onClick={() => set("services", [...(s.services ?? []), { name: "" }])}>Add a service or price</button>
          </Card>

          <Card title="Suppliers and usual materials">
            <p className="muted">Where you buy materials, and what a job usually needs. This is only saved for now: nothing is sent to a supplier.</p>
            {(s.suppliers ?? []).map((sp: any, i: number) => (
              <div key={sp.id} className="grid three">
                <Field label="Supplier"><input value={sp.name} onChange={(e) => set("suppliers", s.suppliers.map((x: any, j: number) => (j === i ? { ...x, name: e.target.value } : x)))} /></Field>
                <Field label="Their order email"><input type="email" value={sp.orderEmail} onChange={(e) => set("suppliers", s.suppliers.map((x: any, j: number) => (j === i ? { ...x, orderEmail: e.target.value } : x)))} /></Field>
                <button type="button" onClick={() => setS({ ...s, suppliers: s.suppliers.filter((_: any, j: number) => j !== i), materials: Object.fromEntries(Object.entries(s.materials ?? {}).map(([k, v]: any) => [k, v.filter((l: any) => l.supplierId !== sp.id)])) })}>Remove</button>
              </div>
            ))}
            <button type="button" onClick={() => set("suppliers", [...(s.suppliers ?? []), { id: `supplier-${Date.now().toString(36)}`, name: "", orderEmail: "" }])}>Add a supplier</button>
            {(s.suppliers ?? []).length > 0 && (s.services ?? []).filter((sv: any) => sv.name).map((sv: any) => (
              <div key={sv.name}>
                <h4>Usual materials for {sv.name}</h4>
                {((s.materials ?? {})[sv.name] ?? []).map((l: any, i: number) => {
                  const upd = (patch: any) => set("materials", { ...s.materials, [sv.name]: s.materials[sv.name].map((x: any, j: number) => (j === i ? { ...x, ...patch } : x)) });
                  return (
                    <div key={i} className="grid three">
                      <Field label="Item"><input value={l.item} onChange={(e) => upd({ item: e.target.value })} /></Field>
                      <Field label="Quantity"><input type="number" min={0} step="any" value={l.quantity} onChange={(e) => upd({ quantity: num(e.target.value) })} /></Field>
                      <Field label="Unit"><input value={l.unit} onChange={(e) => upd({ unit: e.target.value })} /></Field>
                      <Field label="From"><select value={l.supplierId} onChange={(e) => upd({ supplierId: e.target.value })}>
                        {s.suppliers.map((sp: any) => <option key={sp.id} value={sp.id}>{sp.name || "Unnamed supplier"}</option>)}</select></Field>
                      <button type="button" onClick={() => set("materials", { ...s.materials, [sv.name]: s.materials[sv.name].filter((_: any, j: number) => j !== i) })}>Remove</button>
                    </div>
                  );
                })}
                <button type="button" onClick={() => set("materials", { ...(s.materials ?? {}), [sv.name]: [...((s.materials ?? {})[sv.name] ?? []), { item: "", quantity: 1, unit: "each", supplierId: s.suppliers[0].id }] })}>Add a material</button>
              </div>
            ))}
          </Card>

          <Card title="Checks and data">
            <Field label="Spot checks: when a kind of reply is automatic, still show me every…" hint="For example 3 means every 3rd one comes to you to check. 1 means every one does.">
              <input type="number" min={1} value={s.spotCheckEvery ?? ""} onChange={(e) => set("spotCheckEvery", num(e.target.value))} /></Field>
            <Field label="How good a reply must be to count as “Looks good” (1 to 5)" hint="Replies the checker scores lower are marked “Have a closer look”.">
              <input type="number" min={1} max={5} step={0.1} value={s.reviewerPassScore ?? ""} onChange={(e) => set("reviewerPassScore", num(e.target.value))} /></Field>
            <Field label="Keep customer messages for (days)" hint="After this, message text is removed.">
              <input type="number" min={7} value={s.retentionDays ?? ""} onChange={(e) => set("retentionDays", e.target.value === "" ? undefined : num(e.target.value))} /></Field>
            <Field label="Keep health details and anything about a child for (days)" hint="Messages about someone's health, or about a child, are removed sooner: after 90 days unless you change it.">
              <input type="number" min={1} value={s.sensitiveRetentionDays ?? ""} onChange={(e) => set("sensitiveRetentionDays", e.target.value === "" ? undefined : num(e.target.value))} /></Field>
            <Field label="Checkatrade sender addresses" hint="One per line. Emails from checkatrade.com are already read as leads; add any other address that forwards them (for example your own forwarding rule).">
              <textarea rows={3} value={(s.checkatradeSenders ?? []).join("\n")} onChange={(e) => set("checkatradeSenders", e.target.value.split("\n").map((x) => x.trim()).filter(Boolean))} /></Field>
          </Card>
        </fieldset>
        <ErrorNote message={error ? `${error}${field ? ` (${field})` : ""}` : undefined} />
        {done && <p className="note good" role="status">{done}</p>}
        {canEdit && (
          <div className="sticky" style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <button className="primary" disabled={busy}>{busy ? "Saving…" : "Save changes"}</button>
            {error ? <span role="alert" className="error-text" style={{ color: "#B42318" }}>Not saved: {error}{field ? ` (${field})` : ""}</span>
              : dirty ? <span className="muted">Unsaved changes</span>
              : done ? <span role="status" style={{ color: "#1F7A5C" }}>Saved</span> : null}
          </div>
        )}
      </form>
      <LocationsCard />
    </Page>
  );
}

function RouteSelect({ value, onChange, disabled, required }: { value?: string; onChange: (v: string) => void; disabled?: boolean; required?: boolean }) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} required={required}>
      {!required && <option value="">None</option>}
      {required && !value && <option value="">Choose…</option>}
      {ROUTES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

type Suggestion = { services: { name: string; price?: string }[]; workingHours?: { days: number[]; start: string; end: string }; priceGuide: { item: string; range: string }[]; serviceArea: string[] };

// Read the business's website or Google Business Profile and offer services, hours, prices and areas to add.
// Nothing is saved until the owner presses Save at the bottom of the page.
function FillIn({ id, s, setS }: { id: string; s: any; setS: (v: any) => void }) {
  const [url, setUrl] = useState("");
  const [got, setGot] = useState<Suggestion>();
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [added, setAdded] = useState<string>();
  const act = useAction();
  const ask = (body: object) => act.run(async () => { setAdded(undefined); setSkip(new Set()); setGot((await post(`/businesses/${id}/settings/suggest`, body)).suggestion); });
  const tick = (k: string) => (e: { target: { checked: boolean } }) => { const n = new Set(skip); e.target.checked ? n.delete(k) : n.add(k); setSkip(n); };
  const have = new Set((s.services ?? []).map((x: any) => String(x.name).toLowerCase()));
  const add = () => {
    if (!got) return;
    const services = got.services.filter((x, i) => !skip.has(`s${i}`) && !have.has(x.name.toLowerCase()));
    const guide = got.priceGuide.filter((_, i) => !skip.has(`p${i}`)).map((g) => ({ name: g.item, price: g.range }));
    const areas = got.serviceArea.filter((_, i) => !skip.has(`a${i}`));
    setS({
      ...s,
      services: foldPriceGuide({ services: [...(s.services ?? []), ...services], priceGuide: guide.map((g) => ({ item: g.name, range: g.price })) }).services,
      ...(got.workingHours && !skip.has("h") ? { workingHours: got.workingHours } : {}),
      ...(areas.length ? { serviceArea: [...new Set([...(s.serviceArea ?? []), ...areas])] } : {}),
    });
    setGot(undefined);
    setAdded("Added to the form below. Check it, then press Save.");
  };
  const days = (d: number[]) => d.map((n) => DAYS[n - 1]).join(", ");
  return (
    <Card title="Fill this in from your website or Google">
      <p className="muted small">We read your site or your Google Business Profile and suggest services, opening hours, prices and areas. You choose what to keep. Nothing is saved until you press Save.</p>
      <div className="grid two">
        <Field label="Your website"><input placeholder="e.g. yourbusiness.co.uk" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
        <div style={{ alignSelf: "end", display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" disabled={act.busy || !url.trim()} onClick={() => ask({ source: "website", url })}>{act.busy ? "Reading…" : "Read my website"}</button>
          <button type="button" disabled={act.busy} onClick={() => ask({ source: "google" })}>Use my Google profile</button>
        </div>
      </div>
      <ErrorNote message={act.error} />
      {added && <p className="note">{added}</p>}
      {got && (
        <div>
          {got.services.length > 0 && <><h3>Services</h3>{got.services.map((x, i) => (
            <label key={i} className="check"><input type="checkbox" checked={!skip.has(`s${i}`) && !have.has(x.name.toLowerCase())} disabled={have.has(x.name.toLowerCase())} onChange={tick(`s${i}`)} />
              {x.name}{x.price ? ` · ${x.price}` : ""}{have.has(x.name.toLowerCase()) ? " (already listed)" : ""}</label>))}</>}
          {got.workingHours && <><h3>Opening hours</h3>
            <label className="check"><input type="checkbox" checked={!skip.has("h")} onChange={tick("h")} />{days(got.workingHours.days)}, {got.workingHours.start} to {got.workingHours.end} (replaces your current hours)</label></>}
          {got.priceGuide.length > 0 && <><h3>Prices</h3>{got.priceGuide.map((x, i) => (
            <label key={i} className="check"><input type="checkbox" checked={!skip.has(`p${i}`)} onChange={tick(`p${i}`)} />{x.item}: {x.range}</label>))}</>}
          {got.serviceArea.length > 0 && <><h3>Areas</h3>{got.serviceArea.map((x, i) => (
            <label key={i} className="check"><input type="checkbox" checked={!skip.has(`a${i}`)} onChange={tick(`a${i}`)} />{x}</label>))}</>}
          <p style={{ display: "flex", gap: 8 }}>
            <button type="button" className="primary" onClick={add}>Add ticked to the form</button>
            <button type="button" onClick={() => setGot(undefined)}>Cancel</button>
          </p>
        </div>
      )}
    </Card>
  );
}
