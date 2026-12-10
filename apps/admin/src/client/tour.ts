import { driver, type DriveStep } from "driver.js";
import "driver.js/dist/driver.css";
import "./tour.css";
import { post } from "../api";

// The first-visit tour of the client panel: overlays that point at each part of the screen in turn.
// Built on Driver.js (MIT, github.com/kamranahmedse/driver.js). Steps point at data-tour attributes, and any
// step whose element isn't on screen (a phone layout, a section not shown yet) is skipped.
// It opens by itself once per person: "seen" is saved against their login as soon as it opens (so a
// refresh half-way through, a new phone or a private window doesn't bring it back), with a copy in this
// browser in case that save fails. "Show me around" in the sidebar replays it.

const SEEN = (email: string) => `hwb.tour.v1.${email}`;

let shownThisVisit = false; // covers a browser with storage blocked, until the page is next loaded

export function tourSeen(email: string): boolean {
  if (shownThisVisit) return true;
  try { return localStorage.getItem(SEEN(email)) === "1"; } catch { return false; } // storage blocked: their login remembers
}
function markSeen(email: string) {
  shownThisVisit = true;
  try { localStorage.setItem(SEEN(email), "1"); } catch { /* storage blocked */ }
  post("/me/tour-seen").catch(() => { /* the browser copy still holds here */ });
}

const STEPS: (DriveStep & { need?: string })[] = [
  { popover: { title: "Welcome to HeyWorkBot", description: "A quick look around: it takes under a minute. You can close this at any time and replay it from “Show me around”." } },
  { element: "[data-tour=business]", need: "[data-tour=business]", popover: { title: "Your business", description: "Its name and whether WorkBot is answering customers, paused, or still being set up." } },
  { element: "[data-tour=needs-ok]", need: "[data-tour=needs-ok]", popover: { title: "Needs your OK", description: "Replies WorkBot has written wait here. Read them, change a word if you like, and tap Send. Nothing goes to a customer without your OK." } },
  { element: "[data-tour=done]", need: "[data-tour=done]", popover: { title: "Done for you", description: "What WorkBot has handled since yesterday: messages read, times pencilled in, follow-ups sent." } },
  { element: "[data-tour=nav-inbox]", need: "[data-tour=nav-inbox]", popover: { title: "Inbox", description: "Every conversation, from email, WhatsApp, your website and lead sites, in one place. The number shows what's waiting for you." } },
  { element: "[data-tour=nav-bookings]", need: "[data-tour=nav-bookings]", popover: { title: "Diary", description: "Visits WorkBot has booked or pencilled in, taken from your own calendar so nothing is double-booked." } },
  { element: "[data-tour=nav-audit]", need: "[data-tour=nav-audit]", popover: { title: "Audit", description: "Everything WorkBot did and why, and what you changed. Useful if a customer ever asks what was said." } },
  { element: "[data-tour=nav-setup]", need: "[data-tour=nav-setup]", popover: { title: "Set-up: start here", description: "Connect your email or WhatsApp, add your prices and hours, and choose which jobs WorkBot helps with. We'll go through it with you on your setup call." } },
  { element: "[data-tour=replay]", need: "[data-tour=replay]", popover: { title: "Any time", description: "Come back to this tour here. Questions? Just reply to any email from us." } },
];

export function startTour(email: string, onDone?: () => void) {
  markSeen(email);
  const steps = STEPS.filter((s) => !s.need || isShown(document.querySelector(s.need)));
  const d = driver({
    steps,
    showProgress: true,
    progressText: "{{current}} of {{total}}",
    nextBtnText: "Next",
    prevBtnText: "Back",
    doneBtnText: "Got it",
    popoverClass: "hwb-tour",
    overlayOpacity: 0.55,
    stagePadding: 6,
    stageRadius: 12,
    onDestroyed: () => onDone?.(),
  });
  d.drive();
}

function isShown(el: Element | null): boolean {
  if (!el) return false;
  const r = (el as HTMLElement).getBoundingClientRect();
  return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== "hidden";
}
