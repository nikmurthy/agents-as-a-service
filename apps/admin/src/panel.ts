// One build, two panels, chosen by the address it's opened at:
//   heyworkbot.com/admin/  the HeyWorkBot admins's panel (platform admins only)
//   heyworkbot.com/app/    the client panel (business owners and staff)
export type Panel = "team" | "client";
export const panel: Panel = location.pathname.startsWith("/app") ? "client" : "team";
export const panelUrl = (p: Panel) => (p === "client" ? "/app/" : "/admin/");
