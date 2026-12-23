import type { ProspectPage } from "./prospect-pages.js";
import { HANDED_TO_OWNER_REPLY } from "./prospect-draft.js";
import { DATA_HEADING, DATA_POINTS, PROMISE_CARDS, PROMISE_HEADING, WRONG_HEADING, WRONG_TEXT } from "./prospect-page-copy.js";

/**
 * HWB-040: the private "We've already built yours" page, rendered by the server (the website is a static export, so a
 * per-token page can't live in Next). Plain HTML, brand colours and fonts from CLAUDE.md. No prices, stats or testimonials.
 */
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const shell = (title: string, body: string) => `<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer"><title>${esc(title)}</title>
<style>
:root{--ink:#0F2A24;--green:#1F7A5C;--bg:#F4F6F3;--card:#fff;--body:#3E4C48;--muted:#5A6662;--rule:#DDE3DF;--cardrule:#E1E6E2}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--body);font:17px/1.55 Inter,system-ui,sans-serif}
main{max-width:44rem;margin:0 auto;padding:2rem 1.25rem 4rem}h1{color:var(--ink);font-size:2rem;line-height:1.1;letter-spacing:-0.03em;margin:0 0 .75rem}
h2{color:var(--ink);font-size:1.3rem;letter-spacing:-0.02em;margin:2.25rem 0 .75rem;padding-top:1.25rem;border-top:1px solid var(--rule)}
.word{font-size:22px;font-weight:700;letter-spacing:-0.03em;margin:0 0 1.5rem}.word span{color:var(--green)}
.card{background:var(--card);border:1px solid var(--cardrule);border-radius:14px;padding:1rem 1.25rem;margin:0 0 1rem}
.card p{margin:.25rem 0 .75rem}.label{font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:var(--green)}
.owner{border-left:4px solid var(--green)}.muted{color:var(--muted);font-size:15px}.mono{font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:14px}
ul{padding-left:1.1rem}li{margin:.4rem 0}
.mine input{height:3rem;border:1px solid #C9D2CD;border-radius:10px;padding:0 .75rem;font:inherit;color:var(--ink);background:#fff;width:100%;margin:.25rem 0 .75rem}.mine label{font-weight:600;color:var(--ink);font-size:15px}.mine button{display:block;width:100%;min-height:48px;border:0;border-radius:10px;background:#1F7A5C;color:#fff;font:600 16px Inter,system-ui,sans-serif;cursor:pointer}.mine .hp{position:absolute;left:-9999px}
.calc{display:grid;gap:.75rem}.calc label{display:flex;flex-direction:column;gap:.25rem;font-weight:600;color:var(--ink);font-size:15px}.calc input{height:3rem;border:1px solid #C9D2CD;border-radius:10px;padding:0 .75rem;font:inherit;color:var(--ink);background:#fff}.sum{font-size:18px;color:var(--ink);margin:1rem 0 .5rem}
</style>
<body><main><p class="word"><span style="color:#0F2A24">HeyWork</span><span>Bot</span></p>${body}</main></body></html>`;

/**
 * HWB-020: counts how often a private page is opened. Deliberately not posthog-js: that records the full address, and
 * on this page the address IS the private link. This sends one small event straight to PostHog (EU) carrying only the
 * page's row id (meaningless outside the admin): no address, no referrer, no business name, nothing typed, nobody
 * identified, nothing stored on the device. Does nothing when analytics is off (no key) or the visitor sends Do Not Track.
 * Later events (prospect_chat_started, prospect_make_mine_pressed) can reuse `window.hwbTrack`.
 */
export const PROSPECT_EVENTS = ["prospect_page_opened", "prospect_chat_started", "prospect_make_mine_pressed"] as const;
export function prospectAnalyticsScript(pageId: string): string {
  const id = JSON.stringify(String(pageId).replace(/[^0-9a-fA-F-]/g, ""));
  return `<script>(function(){var pid=${id};if(navigator.doNotTrack==="1"||!pid)return;var key;
function send(e){if(!key)return;try{fetch("https://eu.i.posthog.com/i/v0/e/",{method:"POST",keepalive:true,credentials:"omit",referrerPolicy:"no-referrer",headers:{"content-type":"text/plain"},body:JSON.stringify({api_key:key,event:e,distinct_id:"anonymous",properties:{page:pid,"$process_person_profile":false}})}).catch(function(){})}catch(x){}}
window.hwbTrack=send;
fetch("/analytics.json",{cache:"no-store",credentials:"omit"}).then(function(r){return r.ok?r.json():{}}).then(function(j){if(j&&typeof j.posthogKey==="string"&&j.posthogKey){key=j.posthogKey;send("prospect_page_opened")}}).catch(function(){})})();</script>`;
}

export function endedPage(): string {
  return shell("This link has ended · HeyWorkBot", `<h1>This link has ended.</h1><p>If you were sent it by someone at HeyWorkBot, ask them for a new one.</p>`);
}

export function claimedPage(): string {
  return shell("You're on the list · HeyWorkBot", `<h1>Thanks, we have it.</h1><p>We'll be in touch by email to set you up. Nothing is sent to your customers until you say so.</p>`);
}

export function claimFormPage(p: Pick<ProspectPage, "business_name">, message?: string): string {
  return shell("Make this mine · HeyWorkBot", `<h1>Make this mine</h1>${claimFormHtml(p, message)}`);
}

/** HWB-042: the "Make this mine" form. Asks only for a name and email; says plainly what happens next. */
function claimFormHtml(p: Pick<ProspectPage, "business_name">, message?: string): string {
  return `<div class="card mine"><p>Free for 2 weeks, up to 20 enquiries, no card. The 2 weeks start once we've set up ${esc(p.business_name)} with you. Nothing is sent to your customers until you say so.</p>${message ? `<p role="alert"><strong>${esc(message)}</strong></p>` : ""}
<form method="post" action="" id="mine"><label for="mn">Your name</label><input id="mn" name="name" autocomplete="name" required minlength="2" maxlength="100"><label for="me">Your email</label><input id="me" name="email" type="email" autocomplete="email" required maxlength="254"><input class="hp" name="company" tabindex="-1" autocomplete="off" aria-hidden="true"><button type="submit">Make this mine</button></form></div>`;
}

export function prospectPageHtml(p: Pick<ProspectPage, "id" | "business_name" | "trade" | "facts" | "sample_enquiries">): string {
  const samples = p.sample_enquiries.map((s, i) => {
    const handed = s.reply === HANDED_TO_OWNER_REPLY;
    return `<div class="card${handed ? " owner" : ""}"><span class="label">Enquiry ${i + 1}${handed ? " · one for you" : ""}</span>
<p><strong>A customer writes:</strong> ${esc(s.enquiry)}</p>
<p><strong>${handed ? "What WorkBot does" : "The reply WorkBot would draft"}:</strong> ${esc(s.reply)}</p></div>`;
  }).join("");
  const facts = p.facts.map((f) => `<li>${esc(f.value)} <span class="muted">(${esc(f.source)})</span></li>`).join("");
  return shell(`${p.business_name} · HeyWorkBot`, `
<h1>Nothing is sent without your OK.</h1>
<p>We've set up a first look at how HeyWorkBot would handle enquiries for ${esc(p.business_name)}. Every reply below is a draft that waits for you to approve it.</p>
<h2>${esc(PROMISE_HEADING)}</h2>${PROMISE_CARDS.map(([t, x]) => `<div class="card"><strong>${esc(t)}</strong><p>${esc(x)}</p></div>`).join("")}
<h2>${esc(WRONG_HEADING)}</h2><p>${esc(WRONG_TEXT)}</p>
<h2>Three enquiries, three drafts</h2>${samples || `<p class="muted">The examples are still being prepared.</p>`}
<h2>Where we got our facts</h2><p>We only used what is already public about ${esc(p.business_name)}. If anything is wrong, tell us and we'll fix it.</p>${facts ? `<ul>${facts}</ul>` : ""}
<h2>How you stay in charge</h2><p>WorkBot drafts, you decide. Hard ones, like complaints or prices it can't work out, come to you to answer yourself. Every decision is written down so you can see what happened and when.</p>
<div class="card"><span class="label">Example of the log</span><p class="mono">10:42 · Draft reply ready · waiting for your OK</p><p class="muted">An example of the kind of line you'd see. It isn't from a real customer.</p></div>
<h2>What a missed enquiry costs you</h2><p>Not a sales pitch, just a sum you can do with your own figures. Nothing you type here leaves this page.</p>
<div class="card"><div class="calc">
<label>Enquiries you miss, or answer too late, in a week<input id="cm" inputmode="decimal" placeholder="e.g. 3" autocomplete="off"></label>
<label>What a typical job is worth to you (£)<input id="cv" inputmode="decimal" placeholder="e.g. 400" autocomplete="off"></label>
<label>How many of those you'd normally win (%)<input id="cw" inputmode="decimal" placeholder="e.g. 30" autocomplete="off"></label></div>
<p class="sum" id="csum" role="status"><span class="muted">Fill in your three numbers to see the sum.</span></p>
<p class="muted">These are your own numbers, not ours, and the answer is a sum, not a promise: we can't say how many of these you would win back.</p></div>
<script>(function(){var f=new Intl.NumberFormat("en-GB",{style:"currency",currency:"GBP",maximumFractionDigits:0});function n(id){var v=parseFloat(document.getElementById(id).value.replace(/[£,%\\s]/g,""));return isFinite(v)&&v>=0?v:undefined}
function go(){var m=n("cm"),v=n("cv"),w=n("cw"),o=document.getElementById("csum");if(m===undefined||v===undefined||w===undefined||w>100){o.innerHTML='<span class="muted">Fill in your three numbers to see the sum.</span>';return}var k=m*v*w/100;o.innerHTML="On your numbers, that's about <strong>"+f.format(k)+" a week</strong>, or <strong>"+f.format(k*52)+" over a year</strong> if every week were like this."}
["cm","cv","cw"].forEach(function(i){document.getElementById(i).addEventListener("input",go)})})();</script>
<h2>Make this mine</h2>${claimFormHtml(p)}<h2>${esc(DATA_HEADING)}</h2><ul>${DATA_POINTS.map(([t, x]) => `<li><strong>${esc(t)}</strong> ${esc(x)}</li>`).join("")}</ul><p class="muted">More on the <a href="https://heyworkbot.com/trust">trust page</a>.</p>${prospectAnalyticsScript(p.id)}`);
}
