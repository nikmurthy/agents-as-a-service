import { useEffect, useState, type FormEvent } from "react";
import { get, post, put } from "../api";
import { useBiz } from "../ctx";
import { Card, Empty, ErrorNote, Field, Loading, Page, Status, useAction, useLoad, when } from "../ui";

const KIND: Record<string, string> = { gmail: "Gmail", google_calendar: "Google Calendar", whatsapp: "WhatsApp number", web_form: "Website form link", checkatrade_webhook: "Checkatrade leads link", sms_relay: "Text messages from a Mac",
  facebook_page: "Facebook Page (Messenger)", instagram: "Instagram messages", outlook: "Outlook mail", outlook_calendar: "Outlook calendar", cliniko: "Cliniko", halaxy: "Halaxy", calendly: "Calendly", jobber: "Jobber", workable: "Workable", xero: "Xero", freeagent: "FreeAgent", quickbooks: "QuickBooks", google_business: "Google Business Profile" };

export function Connections() {
  const { id, canManage } = useBiz();
  const { data, error, reload } = useLoad(() => get(`/businesses/${id}/connections`), [id]);
  const act = useAction();
  // Connecting happens in another tab (Meta's window), so check again whenever the person comes back to this one.
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") reload(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  }, [reload]);
  const [google, setGoogle] = useState<string>();
  const [jobber, setJobber] = useState<string>();
  const [microsoft, setMicrosoft] = useState<string>();
  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading />;
  const live = data.connections.filter((c: any) => c.status !== "disconnected");
  return (
    <Page title="Connections">
      <ErrorNote message={act.error} />
      {!live.length && <Empty>Nothing is connected yet.</Empty>}
      <div className="list">
        {live.map((c: any) => (
          <div key={c.id} className="row stack">
            <div className="row-top">
              <div><strong>{c.kind === "whatsapp" && c.coexistence ? "WhatsApp Business number (shared with your app)" : KIND[c.kind] ?? c.kind}</strong><div className="muted">{c.kind === "whatsapp" && c.label ? c.label : c.connectedAs ?? c.label}</div></div>
              <div className="row-meta">
                <Status value={c.status} />
                {canManage && <button disabled={act.busy} onClick={() => confirm("Disconnect this? Messages from it will stop arriving.") && act.run(async () => { await post(`/businesses/${id}/connections/${c.id}/disable`); reload(); })}>Disconnect</button>}
              </div>
            </div>
            {c.last_error && <p className="note error">{c.last_error}</p>}
            {["cliniko", "halaxy", "calendly"].includes(c.kind) && c.status === "active" && <p className="muted small">Free times come from {KIND[c.kind]}, and bookings are made there when a customer picks a time.{c.types ? ` ${c.types} appointment type${c.types === 1 ? "" : "s"} found.` : ""}</p>}
            {c.kind === "jobber" && c.status === "active" && <JobberAuto id={id} connId={c.id} on={c.auto} canManage={canManage} onDone={reload} />}
            {c.kind === "workable" && c.status === "active" && <p className="muted small">On any job's page in the Inbox, tap "Add to Workable" to add that person as a candidate.</p>}
            {c.url && <p><code className="wrap">{c.url}</code> <button type="button" onClick={() => navigator.clipboard.writeText(c.url)}>Copy</button></p>}
          </div>
        ))}
      </div>
      {canManage && (<>
        <Card title="Gmail and Google Calendar">
          <p className="muted">Make a one-time link for the owner to sign in to Google. We never see their password.</p>
          <button disabled={act.busy} onClick={() => act.run(async () => setGoogle((await get(`/businesses/${id}/connections/google-link`)).url))}>Make a connect link</button>
          {google && <p><code className="wrap">{google}</code> <button type="button" onClick={() => navigator.clipboard.writeText(google)}>Copy</button></p>}
        </Card>
        {data.integrations?.outlook?.show && <Card title="Outlook and Microsoft 365 calendar">
          {data.integrations.outlook.hiddenFromBusiness && <HiddenNote />}
          <p className="muted">For businesses on Outlook instead of Gmail. One sign-in links their inbox and their calendar. We never see their password.</p>
          {data.microsoftReady
            ? <><button disabled={act.busy} onClick={() => act.run(async () => setMicrosoft((await get(`/businesses/${id}/connections/microsoft-link`)).url))}>Make a connect link</button>
                {microsoft && <p><code className="wrap">{microsoft}</code> <button type="button" onClick={() => navigator.clipboard.writeText(microsoft)}>Copy</button></p>}</>
            : <p className="note">Waiting for the HeyWorkBot admins to set up Microsoft sign-in.</p>}
        </Card>}
        {data.integrations?.facebook?.show && <FacebookPage id={id} onDone={reload} hidden={data.integrations.facebook.hiddenFromBusiness}
          instagram={!!data.integrations.instagram?.show} />}
        <WhatsAppBusiness id={id} ready={data.whatsappSignupReady} connected={live.find((c: any) => c.kind === "whatsapp" && c.coexistence)?.label ?? (live.some((c: any) => c.kind === "whatsapp" && c.coexistence) ? "your number" : undefined)} />
        {live.some((c: any) => c.kind === "whatsapp" && c.coexistence) && <WhoToAnswer id={id} value={data.whatsappPeople} onDone={reload} />}
        <WhatsApp id={id} onDone={reload} />
        {(["cliniko", "halaxy", "calendly"] as const).some((k) => data.integrations?.[k]?.show) && <BookingSystem id={id} onDone={reload} shown={data.integrations} />}
        {data.integrations?.jobber?.show && <Card title="Jobber">
          {data.integrations.jobber.hiddenFromBusiness && <HiddenNote />}
          <p className="muted">New enquiries appear in Jobber as a client and a request, so you can quote and schedule there as usual. The owner signs in to Jobber once; we never see their password.</p>
          {data.jobberReady
            ? <><button disabled={act.busy} onClick={() => act.run(async () => setJobber((await get(`/businesses/${id}/connections/jobber-link`)).url))}>Make a connect link</button>
                {jobber && <p><code className="wrap">{jobber}</code> <button type="button" onClick={() => navigator.clipboard.writeText(jobber)}>Copy</button></p>}</>
            : <p className="note">Waiting for the HeyWorkBot admins to set up Jobber.</p>}
        </Card>}
        {data.integrations?.workable?.show && <Workable id={id} onDone={reload} hidden={data.integrations.workable.hiddenFromBusiness} />}
        {(["xero", "freeagent", "quickbooks"] as const).some((k) => data.integrations?.[k]?.show) && <Accounting id={id} data={data} />}
        {data.integrations?.google_business?.show && <GoogleBusiness id={id} data={data} />}
        <Card title="Add a link for a website form, Checkatrade or texts">
          <div className="buttons">
            <button disabled={act.busy} onClick={() => act.run(async () => { await post(`/businesses/${id}/connections/webhook`, { kind: "web_form" }); reload(); })}>Website form</button>
            <button disabled={act.busy} onClick={() => act.run(async () => { await post(`/businesses/${id}/connections/webhook`, { kind: "checkatrade_webhook" }); reload(); })}>Checkatrade</button>
            <button disabled={act.busy} onClick={() => act.run(async () => { await post(`/businesses/${id}/connections/webhook`, { kind: "sms_relay" }); reload(); })}>Text messages from a Mac</button>
          </div>
          <p className="muted small">Texts from a Mac: the business's iPhone forwards texts to their Mac, and a small relay there sends new ones here. Give them the link and the steps in <code>tools/mac-sms-relay/README.md</code>.</p>
        </Card>
      </>)}
      {data.connections.some((c: any) => c.status === "disconnected") && <p className="muted small">Disconnected items are hidden. Last change {when(data.connections.at(-1)?.created_at)}.</p>}
    </Page>
  );
}

/** The sole trader's one number: the one they already use in the WhatsApp Business app (Meta Embedded Signup). */
function WhatsAppBusiness({ id, ready, connected }: { id: string; ready: boolean; connected?: string }) {
  const [link, setLink] = useState<string>();
  const { busy, error, run } = useAction();
  return (
    <Card title="Your WhatsApp Business number">
      <p>Use the number customers already message. You keep using the WhatsApp Business app exactly as now: you'll see every chat, and replies you approve are sent from your number.</p>
      <ul className="muted small">
        <li>People saved in your phone are left alone, unless they're already customers.</li>
        <li>If you answer a customer yourself in the app, the reply waiting here is dropped, so nobody gets two.</li>
        <li>Replies waiting for you are in this app's Inbox. Everything sent from your number also shows in the WhatsApp Business app.</li>
      </ul>
      {connected && <p className="note">Connected: {connected}. Customer messages to this number now arrive in your Inbox. Use the button below only to connect a different number.</p>}
      {ready ? (<>
        <p className="muted">This opens Meta's own window, where you sign in to Facebook; we never see your password.</p>
        <button disabled={busy} onClick={() => {
          // Open the window straight away (inside the click) so the browser doesn't block it, then send it to the link once we have it.
          const win = window.open("", "_blank");
          let opened = false;
          run(async () => {
            const url = (await get(`/businesses/${id}/connections/whatsapp-link`)).url as string;
            if (win && !win.closed) { win.location.href = url; setLink(undefined); opened = true; } else setLink(url);
          }).then(() => { if (!opened) win?.close(); });
        }}>{connected ? "Connect a different number" : "Click here to connect"}</button>
        {link && <p className="muted">Your browser blocked the new window. <a href={link} target="_blank" rel="noreferrer">Open the connect page</a></p>}
      </>) : <p className="note">Waiting for Meta to approve the platform. Until then, test with a Meta test number below.</p>}
      <ErrorNote message={error} />
    </Card>
  );
}

function WhoToAnswer({ id, value, onDone }: { id: string; value: string; onDone: () => void }) {
  const { busy, error, run } = useAction();
  const set = (people: string) => run(async () => { await put(`/businesses/${id}/whatsapp-people`, { people }); onDone(); });
  return (
    <Card title="Who gets an answer on WhatsApp">
      <fieldset disabled={busy}>
        <legend className="sr-only">Who gets an answer on WhatsApp</legend>
        <label className="choice"><input type="radio" name="people" checked={value !== "everyone"} onChange={() => set("new_and_customers")} />
          <span><strong>New people and customers</strong><br /><span className="muted small">People saved in your phone are left alone, unless they're already customers. Best if this is also your personal number.</span></span></label>
        <label className="choice"><input type="radio" name="people" checked={value === "everyone"} onChange={() => set("everyone")} />
          <span><strong>Everyone</strong><br /><span className="muted small">For a number used only for work.</span></span></label>
      </fieldset>
      <p className="muted small">Personal chats that slip through are set aside by the "Read and sort" step, and you can tap "Not a customer? Ignore" on any reply.</p>
      <ErrorNote message={error} />
    </Card>
  );
}

function WhatsApp({ id, onDone }: { id: string; onDone: () => void }) {
  const [phoneNumberId, setP] = useState("");
  const [accessToken, setT] = useState("");
  const [wabaId, setW] = useState("");
  const { busy, error, run } = useAction();
  const [connected, setConnected] = useState<string>();
  const [tokenWarning, setTokenWarning] = useState<string>();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setConnected(undefined); setTokenWarning(undefined);
    run(async () => {
      const r = await post<{ display?: string; tokenWarning?: string }>(`/businesses/${id}/connections/whatsapp`, { phoneNumberId, wabaId, accessToken });
      setP(""); setW(""); setT(""); setConnected(r?.display ?? "the number"); setTokenWarning(r?.tokenWarning); onDone();
    });
  };
  return (
    <Card title="Connect a number by its ID (Meta test numbers)">
      <form onSubmit={submit}>
        <Field label="Phone number ID" hint="In Meta: WhatsApp → API Setup, under the number. A long number, not the phone number itself."><input required inputMode="numeric" value={phoneNumberId} onChange={(e) => setP(e.target.value)} /></Field>
        <Field label="WhatsApp Business Account ID" hint="Same page, the other long number. Used to ask Meta to send this number's messages here."><input required inputMode="numeric" value={wabaId} onChange={(e) => setW(e.target.value)} /></Field>
        <Field label="Access token" hint="Stored encrypted. It can't be viewed again once saved; paste a new one to replace it."><input required type="password" autoComplete="off" value={accessToken} onChange={(e) => setT(e.target.value)} /></Field>
        <ErrorNote message={error} />
        {connected && <p className="note good" role="status">Connected {connected}. Messages to it now come here.</p>}
        {tokenWarning && <p className="note" role="alert">{tokenWarning}</p>}
        <button className="primary" disabled={busy}>Save</button>
      </form>
    </Card>
  );
}

const SYSTEM_HELP: Record<string, string> = {
  cliniko: "In Cliniko: My info → Manage API keys → Add an API key. The key ends in something like -uk2.",
  halaxy: "Needs Halaxy's API access (a paid add-on from Halaxy). Halaxy gives you a client ID and secret; the IDs below are in your Halaxy account.",
  calendly: "In Calendly: Integrations → API and webhooks → Personal access tokens. Making bookings needs a paid Calendly plan, and the customer's email address.",
};

/** Cliniko, Halaxy or Calendly: free times come from there and bookings are made there. One at a time. */
const HiddenNote = () => <p className="note">Hidden from this business. You can see it because you are an admin (change this in Integrations).</p>;

function BookingSystem({ id, onDone, shown }: { id: string; onDone: () => void; shown: Record<string, { show: boolean; hiddenFromBusiness: boolean }> }) {
  const kinds = (["cliniko", "halaxy", "calendly"] as const).filter((k) => shown[k]?.show);
  const [kind, setKind] = useState<string>(kinds[0]);
  const [f, setF] = useState<Record<string, string>>({});
  const [done, setDone] = useState<string>();
  const { busy, error, run } = useAction();
  const field = (key: string, label: string, hint?: string, secret = false) => (
    <Field label={label} hint={hint}><input required={!["businessId", "practitionerId"].includes(key)} type={secret ? "password" : "text"} autoComplete="off"
      value={f[key] ?? ""} onChange={(e) => setF({ ...f, [key]: e.target.value })} /></Field>
  );
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setDone(undefined);
    run(async () => {
      const r = await post<{ account: string }>(`/businesses/${id}/connections/booking`, { kind, ...f });
      setF({}); setDone(r?.account ?? "it"); onDone();
    });
  };
  return (
    <Card title="Your booking system">
      <p className="muted">If you take bookings in {kinds.map((k) => KIND[k]).join(", ").replace(/, ([^,]*)$/, " or $1")}, WorkBot offers your real free times from there, and books the customer in when they pick one. You don't need Google Calendar as well.</p>
      <form onSubmit={submit}>
        <Field label="Booking system">
          <select value={kind} onChange={(e) => { setKind(e.target.value); setF({}); }}>
            {kinds.map((k) => <option key={k} value={k}>{KIND[k]}{shown[k].hiddenFromBusiness ? " (hidden from the business)" : ""}</option>)}
          </select>
        </Field>
        {shown[kind]?.hiddenFromBusiness && <HiddenNote />}
        <p className="muted small">{SYSTEM_HELP[kind]}</p>
        {kind === "cliniko" && <>
          {field("apiKey", "API key", "Stored encrypted. It can't be viewed again once saved.", true)}
          {field("practitionerId", "Practitioner ID (only if there's more than one)", "Leave empty: if you have more than one, we'll list them for you to pick.")}
        </>}
        {kind === "calendly" && field("token", "Personal access token", "Stored encrypted. It can't be viewed again once saved.", true)}
        {kind === "halaxy" && <>
          {field("clientId", "Client ID")}
          {field("clientSecret", "Client secret", "Stored encrypted.", true)}
          {field("organizationId", "Practice ID", "Your Halaxy Organization ID.")}
          {field("practitionerRoleId", "Practitioner role ID", "Starts PR-.")}
          {field("chargeItemDefinitionId", "Fee ID", "The fee (ChargeItemDefinition) to put on bookings made this way.")}
        </>}
        <ErrorNote message={error} />
        {done && <p className="note good" role="status">Connected {done}. Free times now come from there.</p>}
        <button className="primary" disabled={busy}>Check and connect</button>
      </form>
    </Card>
  );
}

function JobberAuto({ id, connId, on, canManage, onDone }: { id: string; connId: string; on: boolean; canManage: boolean; onDone: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <div>
      <label className="choice"><input type="checkbox" disabled={!canManage || busy} checked={on}
        onChange={(e) => run(async () => { await put(`/businesses/${id}/connections/${connId}/auto`, { on: e.target.checked }); onDone(); })} />
        <span>Add every new enquiry to Jobber<br /><span className="muted small">Off: only when you tap "Add to Jobber" on a job.</span></span></label>
      <ErrorNote message={error} />
    </div>
  );
}

/** Workable: people who get in touch can be added as a candidate on one job, when the owner says. */
function Workable({ id, onDone, hidden }: { id: string; onDone: () => void; hidden: boolean }) {
  const [subdomain, setS] = useState("");
  const [token, setT] = useState("");
  const [jobShortcode, setJ] = useState("");
  const [done, setDone] = useState<string>();
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setDone(undefined);
    run(async () => {
      const r = await post<{ job: string }>(`/businesses/${id}/connections/workable`, { subdomain, token, jobShortcode });
      setS(""); setT(""); setJ(""); setDone(r?.job ?? "the job"); onDone();
    });
  };
  return (
    <Card title="Workable">
      {hidden && <HiddenNote />}
      <p className="muted">Add a person who gets in touch as a candidate on one of your jobs, with one tap from their page in the Inbox. Nobody is added unless you say.</p>
      <form onSubmit={submit}>
        <Field label="Workable account name" hint="The part before .workable.com"><input required value={subdomain} onChange={(e) => setS(e.target.value)} /></Field>
        <Field label="Access token" hint="In Workable: Settings → Integrations → Access token, with permission to read jobs and add candidates. Stored encrypted."><input required type="password" autoComplete="off" value={token} onChange={(e) => setT(e.target.value)} /></Field>
        <Field label="Job code (if you have more than one job open)" hint="Leave empty and we'll list your open jobs."><input value={jobShortcode} onChange={(e) => setJ(e.target.value)} /></Field>
        <ErrorNote message={error} />
        {done && <p className="note good" role="status">Connected. People will be added to {done}.</p>}
        <button className="primary" disabled={busy}>Check and connect</button>
      </form>
    </Card>
  );
}

/** Messenger and Instagram DMs, through the business's Facebook Page. */
function FacebookPage({ id, onDone, hidden, instagram }: { id: string; onDone: () => void; hidden: boolean; instagram: boolean }) {
  const [pageId, setP] = useState("");
  const [pageToken, setT] = useState("");
  const [ig, setIg] = useState(instagram);
  const [done, setDone] = useState<string>();
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setDone(undefined);
    run(async () => {
      const r = await post<{ page: string; instagram?: string }>(`/businesses/${id}/connections/facebook`, { pageId, pageToken, instagram: ig && instagram });
      setP(""); setT(""); setDone(r ? `${r.page}${r.instagram ? ` and ${r.instagram}` : ""}` : "the Page"); onDone();
    });
  };
  return (
    <Card title={instagram ? "Facebook Messenger and Instagram" : "Facebook Messenger"}>
      {hidden && <HiddenNote />}
      <p className="muted">Messages people send to the business's Facebook Page{instagram ? " or its Instagram account" : ""} arrive here and are answered like any other. Replies can only go within 24 hours of the person's last message, as Meta requires.</p>
      <form onSubmit={submit}>
        <Field label="Facebook Page ID" hint="On the Page: About → Page transparency. A long number."><input required inputMode="numeric" value={pageId} onChange={(e) => setP(e.target.value)} /></Field>
        <Field label="Page access token" hint="From Meta for Developers, for this Page, with permission to manage its messages. Stored encrypted."><input required type="password" autoComplete="off" value={pageToken} onChange={(e) => setT(e.target.value)} /></Field>
        {instagram && <label className="choice"><input type="checkbox" checked={ig} onChange={(e) => setIg(e.target.checked)} /><span>Also connect the Instagram account linked to this Page</span></label>}
        <ErrorNote message={error} />
        {done && <p className="note good" role="status">Connected {done}.</p>}
        <button className="primary" disabled={busy}>Check and connect</button>
      </form>
    </Card>
  );
}

/** Xero, FreeAgent or QuickBooks, for the bookkeeper on Your team: read-only. The owner signs in through a link. */
function Accounting({ id, data }: { id: string; data: any }) {
  const [link, setLink] = useState<{ kind: string; url: string }>();
  const act = useAction();
  const names: Record<string, string> = { xero: "Xero", freeagent: "FreeAgent", quickbooks: "QuickBooks" };
  const kinds = (["xero", "freeagent", "quickbooks"] as const).filter((k) => data.integrations?.[k]?.show);
  return (
    <Card title="Accounting (for your bookkeeper)">
      {kinds.some((k) => data.integrations[k].hiddenFromBusiness) && <HiddenNote />}
      <p className="muted">Lets the bookkeeper on Your team see overdue invoices, so it can write payment reminders, and send you a weekly money summary. Read-only: nothing in your accounts is changed. The owner signs in once; we never see their password.</p>
      <div className="buttons">
        {kinds.map((k) => (
          <button key={k} disabled={act.busy || !data.accountingReady?.[k]} title={data.accountingReady?.[k] ? "" : `Waiting for the HeyWorkBot admins to set up ${names[k]}`}
            onClick={() => act.run(async () => setLink({ kind: k, url: (await get(`/businesses/${id}/connections/accounting-link/${k}`)).url }))}>
            {names[k]}{data.accountingReady?.[k] ? "" : " (coming soon)"}
          </button>
        ))}
      </div>
      {link && <p>Open this to connect {names[link.kind]}: <code className="wrap">{link.url}</code> <button type="button" onClick={() => navigator.clipboard.writeText(link.url)}>Copy</button></p>}
      <ErrorNote message={act.error} />
    </Card>
  );
}

/** Google Business Profile, for the marketing assistant: new reviews get a suggested reply. */
function GoogleBusiness({ id, data }: { id: string; data: any }) {
  const [url, setUrl] = useState<string>();
  const act = useAction();
  return (
    <Card title="Google Business Profile (reviews)">
      {data.integrations.google_business.hiddenFromBusiness && <HiddenNote />}
      <p className="muted">Lets the marketing assistant on Your team see new Google reviews and suggest a reply. Replies are public, so each one waits for your OK unless you choose to let replies to 4 and 5 star reviews go automatically. The owner signs in with the Google account that manages the profile.</p>
      {data.googleBusinessReady
        ? <><button disabled={act.busy} onClick={() => act.run(async () => setUrl((await get(`/businesses/${id}/connections/google-business-link`)).url))}>Make a connect link</button>
            {url && <p><code className="wrap">{url}</code> <button type="button" onClick={() => navigator.clipboard.writeText(url)}>Copy</button></p>}</>
        : <p className="note">Waiting for Google to approve HeyWorkBot for Business Profile access.</p>}
      <ErrorNote message={act.error} />
    </Card>
  );
}
