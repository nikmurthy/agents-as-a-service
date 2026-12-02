"use client";

import { useEffect } from "react";
import { startAnalytics } from "@/lib/analytics";

/** Starts PostHog once the page has loaded (see lib/analytics.ts). Renders nothing. */
export function Analytics() {
  useEffect(() => { void startAnalytics(); }, []);
  return null;
}
