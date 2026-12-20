// The Sign-ups page "Preview in dark mode" tick decides the look, whatever the viewer's device is set to.
import { test } from "node:test";
import assert from "node:assert/strict";
import { previewHtml } from "../apps/admin/src/emailPreview.js";

const html = "<style>@media (prefers-color-scheme:dark){.page{background:#0F2A24}}</style><body class=page>";

test("dark on makes the dark rules always apply", () => {
  const out = previewHtml(html, true);
  assert.ok(out.includes("@media all{.page{background:#0F2A24}}"));
  assert.ok(!/prefers-color-scheme/.test(out));
});

test("dark off makes the dark rules never apply", () => {
  const out = previewHtml(html, false);
  assert.ok(out.includes("@media not all{"));
  assert.ok(!/prefers-color-scheme/.test(out));
});
