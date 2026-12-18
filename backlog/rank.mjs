#!/usr/bin/env node
// Reads backlog/items/*.md (YAML-ish front matter), checks them, and writes backlog/QUEUE.md.
//   node backlog/rank.mjs            rebuild QUEUE.md
//   node backlog/rank.mjs --check    validate only; exit 1 on problems (used in CI)
// No dependencies. Front matter is flat "key: value" lines; lists are [a, b, c].

import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const itemsDir = join(root, "items");
const CHECK = process.argv.includes("--check");

const STATUSES = ["idea", "ready", "in-progress", "in-review", "merged", "parked"];
const TYPES = ["fix", "feature", "tech-debt", "compliance", "site", "growth", "owner-task"];
const EFFORT = { S: 1, M: 2, L: 4 };
const OPEN = new Set(["idea", "ready", "in-progress", "in-review"]);

function parseValue(v) {
  v = v.trim();
  if (v.startsWith("[") && v.endsWith("]")) {
    return v.slice(1, -1).split(",").map((s) => s.trim()).filter(Boolean);
  }
  if (v === "true") return true;
  if (v === "false") return false;
  if (/^-?\d+$/.test(v)) return Number(v);
  if (v.length > 1 && /^(["']).*\1$/.test(v)) return v.slice(1, -1);
  return v;
}

function parseItem(file) {
  const text = readFileSync(join(itemsDir, file), "utf8");
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`${file}: no front matter`);
  const meta = {};
  for (const line of m[1].split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const i = line.indexOf(":");
    if (i < 0) throw new Error(`${file}: bad line "${line}"`);
    meta[line.slice(0, i).trim()] = parseValue(line.slice(i + 1));
  }
  meta.file = file;
  meta.body = m[2].trim();
  return meta;
}

const gates = JSON.parse(readFileSync(join(root, "gates.json"), "utf8"));
const items = readdirSync(itemsDir).filter((f) => f.endsWith(".md")).sort().map(parseItem);
const byId = new Map(items.map((i) => [i.id, i]));

const problems = [];
for (const it of items) {
  const p = (msg) => problems.push(`${it.file}: ${msg}`);
  if (!it.id || !/^HWB-\d{3,}$/.test(it.id)) p("id must look like HWB-014");
  if (!it.file.startsWith(it.id + "-")) p("file name must start with the id");
  if (!it.title) p("missing title");
  if (!STATUSES.includes(it.status)) p(`status must be one of ${STATUSES.join(", ")}`);
  if (!TYPES.includes(it.type)) p(`type must be one of ${TYPES.join(", ")}`);
  for (const k of ["impact", "urgency"]) {
    if (!(it[k] >= 1 && it[k] <= 5)) p(`${k} must be 1-5`);
  }
  if (!EFFORT[it.effort]) p("effort must be S, M or L");
  for (const b of it.blocked_by ?? []) {
    if (!byId.has(b) && !(b in gates)) p(`blocked_by "${b}" is neither an item id nor a gate in gates.json`);
  }
  for (const c of it.clears ?? []) {
    if (!(c in gates)) p(`clears "${c}" is not a gate in gates.json`);
  }
  if (it.id && byId.get(it.id) !== it) p("duplicate id");
  for (const f of it.touches ?? []) {
    if (!existsSync(join(root, "..", f))) console.warn(`warning: ${it.file}: touches "${f}" does not exist (new file, or moved?)`);
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
if (CHECK) {
  console.log(`${items.length} items OK`);
  process.exit(0);
}

// A blocker is cleared when it is a gate marked cleared, or an item that is merged.
function openBlockers(it) {
  return (it.blocked_by ?? []).filter((b) =>
    b in gates ? !gates[b].cleared : byId.get(b).status !== "merged",
  );
}

function score(it) {
  const base = (it.impact * 2 + it.urgency * 3) / EFFORT[it.effort];
  return Math.round((base + (it.launch_gate ? 5 : 0)) * 10) / 10;
}

const open = items.filter((i) => OPEN.has(i.status));
const isOwner = (i) => i.type === "owner-task" || i.needs_owner === true;
const ownerTasks = open.filter((i) => i.type === "owner-task" || (i.needs_owner === true && !openBlockers(i).length));
const blocked = open.filter((i) => openBlockers(i).length && i.type !== "owner-task");
const buildable = open.filter(
  (i) => i.status === "ready" && !openBlockers(i).length && i.type !== "owner-task" && i.needs_owner !== true,
);
const needsTriage = open.filter((i) => i.status === "idea" && !openBlockers(i).length && !isOwner(i));

// Group buildable items that touch the same file so they go in one branch (avoids merge conflicts).
const parent = new Map(buildable.map((i) => [i.id, i.id]));
const find = (x) => (parent.get(x) === x ? x : (parent.set(x, find(parent.get(x))), parent.get(x)));
const fileOwner = new Map();
for (const it of buildable) {
  for (const f of it.touches ?? []) {
    if (fileOwner.has(f)) parent.set(find(it.id), find(fileOwner.get(f)));
    else fileOwner.set(f, it.id);
  }
}
const groups = new Map();
for (const it of buildable) {
  const g = find(it.id);
  if (!groups.has(g)) groups.set(g, []);
  groups.get(g).push(it);
}
const ranked = [...groups.values()]
  .map((g) => {
    g.sort((a, b) => score(b) - score(a));
    return { items: g, score: Math.max(...g.map(score)) };
  })
  .sort((a, b) => b.score - a.score);

const row = (it) =>
  `| ${it.id} | ${it.title} | ${it.type} | ${it.effort} | ${score(it)}${it.launch_gate ? " 🚦" : ""} |`;
const head = "| ID | Title | Type | Effort | Score |\n|---|---|---|---|---|";

let out = `# Build queue

*Generated by \`node backlog/rank.mjs\` — do not edit by hand. Score = (2 × impact + 3 × urgency) ÷ effort (S=1, M=2, L=4), +5 for launch gates (🚦).*

Open gates: ${Object.entries(gates).filter(([, g]) => !g.cleared).map(([k]) => k).join(", ") || "none"}

## 1. Build next (ready, unblocked)

Take the first group from the top. Items in a group touch the same files, so do them in **one branch, one PR**.

`;
if (!ranked.length) out += "_Nothing is marked `ready` yet. Triage the ideas below._\n\n";
ranked.forEach((g, n) => {
  out += `### Group ${n + 1}${g.items.length > 1 ? ` (${g.items.length} items, shared files)` : ""}\n\n${head}\n${g.items.map(row).join("\n")}\n\n`;
});

out += `## 2. Needs triage (ideas without enough detail to build)\n\n`;
out += needsTriage.length
  ? `${head}\n${needsTriage.sort((a, b) => score(b) - score(a)).map(row).join("\n")}\n\n`
  : "_None._\n\n";

out += `## 3. Needs you (owner tasks and approvals)\n\n`;
out += ownerTasks.length
  ? `| ID | What | Unblocks | After |\n|---|---|---|---|\n${ownerTasks
      .map((i) => {
        const unblocks = [
          ...(i.clears ?? []),
          ...open.filter((o) => (o.blocked_by ?? []).includes(i.id)).map((o) => o.id),
        ];
        return `| ${i.id} | ${i.title} | ${unblocks.join(", ") || "-"} | ${openBlockers(i).join(", ") || "-"} |`;
      })
      .join("\n")}\n\n`
  : "_None._\n\n";

out += `## 4. Blocked\n\n`;
out += blocked.length
  ? `| ID | Title | Waiting on |\n|---|---|---|\n${blocked
      .map((i) => `| ${i.id} | ${i.title} | ${openBlockers(i).join(", ")} |`)
      .join("\n")}\n\n`
  : "_None._\n\n";

const inFlight = open.filter((i) => i.status === "in-progress" || i.status === "in-review");
out += `## 5. In flight\n\n`;
out += inFlight.length ? `${head}\n${inFlight.map(row).join("\n")}\n` : "_None._\n";

writeFileSync(join(root, "QUEUE.md"), out);
console.log(
  `QUEUE.md written: ${buildable.length} buildable in ${ranked.length} groups, ${needsTriage.length} to triage, ${ownerTasks.length} for you, ${blocked.length} blocked.`,
);
