import { parseArgs } from "node:util";
import { closePool, many, withAdmin, withTenant } from "../db.js";
import { addWebhook, connectWhatsApp, createTenant, setTenantStatus, tenantBySlug } from "../onboarding.js";
import { googleConnectLink } from "../app.js";
import { releaseQueue } from "../jobs/queue.js";
import { removeDemoData, seedDemoData } from "../demo-data.js";

const HELP = `
Onboard and manage businesses.

  npm run prod:tenant -- create --slug marks-flooring --name "Mark's Flooring" --pack flooring \\
       --owner "Mark Jones" --owner-email mark@example.com \\
       [--use-cases answer_enquiries,book_appointments]
  npm run prod:tenant -- google-link --slug marks-flooring          New link for the owner to connect Gmail + Calendar
  read -s TENANT_WA_TOKEN && export TENANT_WA_TOKEN       (paste the token; kept out of shell history)
  npm run prod:tenant -- whatsapp --slug marks-flooring --phone-number-id 1234
  npm run prod:tenant -- add-form --slug marks-flooring [--label "Website contact form"]
  npm run prod:tenant -- add-checkatrade-webhook --slug marks-flooring
  npm run prod:tenant -- activate --slug marks-flooring             Start handling messages
  npm run prod:tenant -- show --slug marks-flooring
  npm run prod:tenant -- demo-data [--slug test-business]           Fill a business with made-up customers for a demo (run again to refresh)
  npm run prod:tenant -- demo-data [--slug test-business] --remove  Take all the demo data away again
`;

const [cmd, ...rest] = process.argv.slice(2);
const { values: a } = parseArgs({
  args: rest, strict: false,
  options: {
    slug: { type: "string" }, name: { type: "string" }, pack: { type: "string" },
    owner: { type: "string" }, "owner-whatsapp": { type: "string" }, "owner-email": { type: "string" },
    "use-cases": { type: "string" }, "phone-number-id": { type: "string" }, token: { type: "string" }, label: { type: "string" },
  },
}) as { values: Record<string, string | undefined> };

try {
  switch (cmd) {
    case "create": {
      const r = await createTenant({
        slug: a.slug!, name: a.name!, pack: a.pack!,
        owner: { name: a.owner!, email: a["owner-email"], whatsapp: a["owner-whatsapp"] },
        useCases: a["use-cases"]?.split(","),
      });
      console.log(`Created ${a.name} (${r.id}).

Next steps:
1. Send the owner this link to connect Gmail and Google Calendar (valid 7 days):
   ${r.googleLink}
2. They approve replies in the admin app (Inbox), signing in with their email.
3. Connect their WhatsApp number:  read -s TENANT_WA_TOKEN && export TENANT_WA_TOKEN, then npm run prod:tenant -- whatsapp --slug ${a.slug} --phone-number-id ...
4. Add website form / Checkatrade webhooks if they have them:  add-form, add-checkatrade-webhook
5. Check the settings (prices, hours, area) in the tenants table, then:  npm run prod:tenant -- activate --slug ${a.slug}`);
      break;
    }
    case "google-link": console.log(googleConnectLink((await tenantBySlug(a.slug!)).id)); break;
    case "whatsapp": {
      // Token from the environment so it never appears in shell history or process lists.
      const token = process.env.TENANT_WA_TOKEN ?? a.token;
      if (!token) throw new Error("Set TENANT_WA_TOKEN (read -s TENANT_WA_TOKEN && export TENANT_WA_TOKEN) first");
      await connectWhatsApp((await tenantBySlug(a.slug!)).id, a["phone-number-id"]!, token);
      console.log("WhatsApp connected. Run: unset TENANT_WA_TOKEN");
      break;
    }
    case "add-form": console.log(`Point the website form's webhook at:\n${await addWebhook((await tenantBySlug(a.slug!)).id, "web_form", a.label)}`); break;
    case "add-checkatrade-webhook": console.log(`Give Checkatrade this lead webhook URL:\n${await addWebhook((await tenantBySlug(a.slug!)).id, "checkatrade_webhook")}`); break;
    case "activate": await setTenantStatus((await tenantBySlug(a.slug!)).id, "active"); console.log("Active."); break;
    case "demo-data": {
      // With no --slug, use the business if there is only one.
      let id: string;
      if (a.slug) id = (await tenantBySlug(a.slug)).id;
      else {
        const all = await withAdmin((db) => many<{ id: string; slug: string }>(db, "select id, slug from tenants where status <> 'closed' order by created_at"));
        if (all.length !== 1) throw new Error(`Say which business with --slug (${all.map((t) => t.slug).join(", ") || "none found"}).`);
        id = all[0].id;
      }
      if (rest.includes("--remove")) {
        const r = await removeDemoData(id);
        console.log(`Removed ${r.customers} demo customers and ${r.connections} demo connections.`);
      } else {
        const r = await seedDemoData(id);
        console.log(`Added ${r.customers} demo customers (${r.pending} waiting for your OK) and ${r.connections} demo connections. Real customers and connections are untouched. Nothing sent to a demo customer leaves the system.`);
      }
      break;
    }
    case "show": {
      const t = await tenantBySlug(a.slug!);
      await withTenant(t.id, async (db) => {
        console.log(`${t.name} – ${t.status}`);
        console.table(await many(db, "select kind, external_id, status, last_error from channel_connections order by kind"));
        console.table(await many(db, "select use_case, enabled from tenant_use_cases"));
        console.table(await many(db, "select name, email, role from tenant_members"));
        console.table(await many(db, "select status, count(*)::int from drafts group by status"));
      });
      break;
    }
    default: console.log(HELP);
  }
} finally {
  await releaseQueue();
  await closePool();
}
