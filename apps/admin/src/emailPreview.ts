/**
 * Emails put their dark colours inside `@media (prefers-color-scheme:dark)`, which follows the viewer's device,
 * so a tick box can't switch it. For the preview we rewrite the query: dark on → always applies, dark off → never.
 */
export function previewHtml(html: string, dark: boolean): string {
  return html.replace(/@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/gi, dark ? "@media all" : "@media not all");
}
