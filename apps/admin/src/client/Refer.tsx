import { useState } from "react";
import { get } from "../api";
import { useBiz } from "../ctx";
import { ErrorNote, Loading, useLoad } from "../ui";

// Refer a business: the owner's own link to pass on. They see counts only, never who signed up.
export function Refer() {
  const { id } = useBiz();
  const d = useLoad(() => get(`/businesses/${id}/referrals`), [id]);
  const [copied, setCopied] = useState(false);
  if (d.error) return <ErrorNote message={d.error} />;
  if (!d.data) return <Loading />;
  const r = d.data;
  const reward = r.enquiriesEach ? `${r.enquiriesEach} extra free enquiries` : "extra free enquiries";
  const text = `I use HeyWorkBot to answer customer enquiries the way I would. There's a 2-week free trial: ${r.link}`;
  return (
    <section className="cos">
      <header className="chead"><span className="mono">Pass it on</span><h1>Refer a business</h1></header>
      <p className="lead-small">Know another sole trader or small team who'd want this? Share your link. When they start paying, you both get {reward}.</p>
      <div className="ccard">
        <p><code className="wrap">{r.link}</code></p>
        <div className="buttons">
          <button className="primary" onClick={async () => { await navigator.clipboard.writeText(r.link); setCopied(true); }}>{copied ? "Link copied" : "Copy link"}</button>
          <a className="button" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>
        </div>
      </div>
      <h2 className="clabel">So far</h2>
      <div className="refer-stats">
        {[[r.signed_up, "signed up with your link"], [r.set_up, "set up and trying it"], [r.paying, "paying"], [r.bonusEnquiries, "extra free enquiries earned"]].map(([n, l]) => (
          <div key={l as string} className="ccard"><strong>{n}</strong><span className="small muted">{l}</span></div>
        ))}
      </div>
      <p className="muted small">We don't show you who signed up: that's theirs to tell you. Only new sign-ups count, and not your own.</p>
    </section>
  );
}
