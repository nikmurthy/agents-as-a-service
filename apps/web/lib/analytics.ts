import type { PostHog } from "posthog-js";

/**
 * Visit counts with PostHog (EU Cloud, Frankfurt). Nothing is stored on the visitor's device (no cookies, no local
 * storage), there are no session recordings, and nobody is identified: no email or name is ever sent.
 *
 * The project key isn't in the code. The platform server hands it out at /analytics.json from its POSTHOG_KEY setting,
 * so with no key (or in local preview) analytics simply stays off.
 */

let posthog: PostHog | undefined;
let starting: Promise<void> | undefined;

export function startAnalytics(): Promise<void> {
  starting ??= (async () => {
    try {
      const res = await fetch("/analytics.json", { cache: "no-store" });
      if (!res.ok) return;
      const { posthogKey } = (await res.json()) as { posthogKey?: unknown };
      if (typeof posthogKey !== "string" || !posthogKey) return;
      const { default: ph } = await import("posthog-js");
      ph.init(posthogKey, {
        api_host: "https://eu.i.posthog.com",
        persistence: "memory", // nothing on the device, so no cookie banner is needed
        person_profiles: "identified_only", // and nobody is ever identified
        capture_pageview: "history_change",
        respect_dnt: true,
        disable_session_recording: true,
        disable_surveys: true,
        disable_external_dependency_loading: true, // never loads extra scripts from PostHog
        advanced_disable_flags: true,
        capture_heatmaps: false,
        capture_dead_clicks: false,
        capture_exceptions: false,
      });
      posthog = ph;
    } catch {
      /* analytics is optional: the page works the same without it */
    }
  })();
  return starting;
}

/** Records an event. Never pass personal details (emails, names) in props. */
export function track(event: string, props?: Record<string, string>) {
  void startAnalytics().then(() => posthog?.capture(event, props));
}
