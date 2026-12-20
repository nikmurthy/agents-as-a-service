import { useState } from "react";
import { get, post, put } from "../api";
import { Empty, ErrorNote, Loading, Page, useAction, useLoad } from "../ui";

// Website SEO: how each page of heyworkbot.com shows in Google and in link previews (WhatsApp, LinkedIn,
// Facebook, X). Changes go live within a minute, no deploy. Leaving a box empty keeps what the page was built with.
type Fields = { title?: string; description?: string; shareTitle?: string; shareDescription?: string; shareImage?: string; shareImageAlt?: string };
type SitePage = { path: string; title: string; description: string; shareTitle: string; shareDescription: string; shareImage: string; shareImageAlt: string; hidden: boolean };

const GROUPS: [string, (p: string) => boolean][] = [
  ["Main pages", (p) => !/^\/(for|blog|ai-cheat-sheet)(\/|$)/.test(p)],
  ["Industries", (p) => /^\/for(\/|$)/.test(p)],
  ["Guides (blog)", (p) => /^\/blog(\/|$)/.test(p)],
  ["AI cheat sheet", (p) => /^\/ai-cheat-sheet(\/|$)/.test(p)],
];

export function Seo() {
  const d = useLoad(() => get("/platform/seo"), []);
  const [open, setOpen] = useState<string>();
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const pages: SitePage[] = d.data.pages;
  const o: Record<string, Fields> = d.data.overrides ?? {};
  const all = o["*"] ?? {};
  return (
    <Page title="Website SEO" eyebrow="Admin only">
      <p className="lead">How each page of heyworkbot.com shows in Google and when someone shares a link. Changes go live within a minute. Leave a box empty to keep what the page was built with.</p>
      <p className="muted small">Google can take a few days to pick up a change. To nudge it, use URL Inspection in Google Search Console. WhatsApp and LinkedIn keep old previews for a while too; LinkedIn's Post Inspector refreshes them.</p>

      <div className="card">
        <div className="row-head"><div><strong>Link previews for every page</strong><div className="muted small">Used on any page that doesn't have its own.</div></div>
          <button onClick={() => setOpen(open === "*" ? undefined : "*")}>{open === "*" ? "Close" : Object.keys(all).length ? "Edit" : "Set"}</button></div>
        {open === "*" && <Editor path="*" built={pages.find((p) => p.path === "/")} saved={all} onDone={() => { d.reload(); }} />}
      </div>

      {!pages.length ? <Empty>The website hasn't been built on this server, so there are no pages to show.</Empty> : GROUPS.map(([name, test]) => {
        const list = pages.filter((p) => test(p.path));
        if (!list.length) return null;
        return (
          <section key={name}>
            <h2 className="section-label">{name}</h2>
            <div className="list">
              {list.map((p) => {
                const saved = o[p.path] ?? {};
                return (
                  <div key={p.path} className="seo-row">
                    <button className="seo-head" aria-expanded={open === p.path} onClick={() => setOpen(open === p.path ? undefined : p.path)}>
                      <span><strong>{saved.title || p.title}</strong><span className="muted small mono"> {p.path}</span></span>
                      <span>{p.hidden && <span className="pill">Hidden from Google</span>} {Object.keys(saved).length > 0 && <span className="pill good">Changed</span>}</span>
                    </button>
                    {open === p.path && <Editor path={p.path} built={p} saved={saved} onDone={() => d.reload()} />}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </Page>
  );
}

function Count({ v, fallback, good, max }: { v?: string; fallback: string; good: [number, number]; max: number }) {
  const n = (v || fallback).length;
  const ok = n >= good[0] && n <= good[1];
  return <span className={`small ${ok ? "muted" : "warn"}`}>{n} characters{ok ? "" : ` (aim for ${good[0]} to ${good[1]})`}{n > max ? " — too long" : ""}</span>;
}

function Editor({ path, built, saved, onDone }: { path: string; built?: SitePage; saved: Fields; onDone: () => void }) {
  const [f, setF] = useState<Fields>(saved);
  const a = useAction();
  const site = path === "*";
  const set = (k: keyof Fields) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const b = built ?? ({} as SitePage);
  // The built picture's address is https://heyworkbot.com/...; load it from this server so it shows anywhere.
  const shareImage = f.shareImage ? `/site-images/${f.shareImage}.jpg` : b.shareImage?.replace(/^https:\/\/heyworkbot\.com/, "");
  const changed = JSON.stringify(f) !== JSON.stringify(saved);
  const upload = (file?: File) => file && a.run(async () => {
    const data = await toShareImage(file);
    const { id } = await post("/platform/seo/images", { data });
    setF({ ...f, shareImage: id });
  });
  return (
    <div className="seo-edit">
      {!site && (<>
        <h3>In Google</h3>
        <label className="field"><span className="label">Title</span>
          <input value={f.title ?? ""} onChange={set("title")} placeholder={b.title} maxLength={70} />
          <Count v={f.title} fallback={b.title} good={[30, 60]} max={60} />
          <span className="muted small">Used exactly as you write it, so add “ · HeyWorkBot” at the end if you want it.</span></label>
        <label className="field"><span className="label">Description</span>
          <textarea rows={3} value={f.description ?? ""} onChange={set("description")} placeholder={b.description} maxLength={200} />
          <Count v={f.description} fallback={b.description} good={[70, 160]} max={160} /></label>
        <div className="serp" aria-label="How it might look in Google">
          <span className="serp-url">heyworkbot.com{path === "/" ? "" : path.replace(/\//g, " › ").replace(/^ › /, " › ")}</span>
          <span className="serp-title">{(f.title || b.title).slice(0, 60)}{(f.title || b.title).length > 60 ? "…" : ""}</span>
          <span className="serp-desc">{(f.description || b.description).slice(0, 160)}{(f.description || b.description).length > 160 ? "…" : ""}</span>
        </div>
        {b.hidden && <p className="note small">This page is hidden from Google (noindex), so these only matter if that changes.</p>}
      </>)}

      <h3>When the link is shared</h3>
      <label className="field"><span className="label">Title</span>
        <input value={f.shareTitle ?? ""} onChange={set("shareTitle")} placeholder={b.shareTitle} maxLength={100} /></label>
      <label className="field"><span className="label">Text</span>
        <textarea rows={2} value={f.shareDescription ?? ""} onChange={set("shareDescription")} placeholder={b.shareDescription} maxLength={300} /></label>
      <div className="field"><span className="label">Picture</span>
        <span className="muted small">Cropped to 1200 × 630 (the size WhatsApp, LinkedIn and Facebook use). Keep words away from the edges.</span>
        <div className="buttons">
          <label className="file-button">Choose a picture<input type="file" accept="image/*" hidden onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {f.shareImage && <button className="link" onClick={() => setF({ ...f, shareImage: undefined, shareImageAlt: undefined })}>Use the original picture</button>}
        </div></div>
      {f.shareImage && <label className="field"><span className="label">Describe the picture</span>
        <input value={f.shareImageAlt ?? ""} onChange={set("shareImageAlt")} placeholder="For people using screen readers" maxLength={200} /></label>}
      <div className="share-card" aria-label="How the link preview might look">
        {shareImage && <img src={shareImage} alt="" />}
        <div><span className="muted small">heyworkbot.com</span><strong>{f.shareTitle || b.shareTitle}</strong><span className="small">{f.shareDescription || b.shareDescription}</span></div>
      </div>

      <div className="buttons">
        <button className="primary" disabled={a.busy || !changed} onClick={() => a.run(async () => { await put("/platform/seo", { path, fields: f }); onDone(); })}>Save</button>
        {Object.keys(saved).length > 0 && <button disabled={a.busy} onClick={() => a.run(async () => { await put("/platform/seo", { path, fields: {} }); setF({}); onDone(); })}>Back to the original</button>}
      </div>
      <ErrorNote message={a.error} />
    </div>
  );
}

/** Crops the middle of a picture to 1200 × 630 and saves it as a JPEG (base64). */
async function toShareImage(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const W = 1200, H = 630, scale = Math.max(W / img.width, H / img.height);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#F4F6F3"; ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, (W - img.width * scale) / 2, (H - img.height * scale) / 2, img.width * scale, img.height * scale);
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
}
