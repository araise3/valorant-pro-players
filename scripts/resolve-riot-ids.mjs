// Resolves every account's current Riot ID and stores the result in the site Worker's KV store,
// which /api/players and /go read. Run by .github/workflows/riot-ids.yml; Riot IDs never enter the
// repo (players.json stays PUUID-only).
//
//   CLOUDFLARE_KV_TOKEN=... node scripts/resolve-riot-ids.mjs [--dry-run] [--limit N]
//
// Lookups go through vlravg.com/api/account-by-puuid. With X-Name-Lookup: teammate vlravg answers
// from its workflow HenrikDev key, never the one its visitors search with. Its RR collector can hold
// that key for hours, so on a 429 the run moves to vlravg's ordinary (site) pool, whose requests
// yield to its visitors. One request at a time, spaced, so ~500 accounts take about 35 minutes.
// A failed lookup keeps the last known Riot ID.

import { readFileSync, appendFileSync } from "node:fs";

const ACCOUNT_ID = "93c06b602c99e1f2aff33315515de690";
const NAMESPACE_ID = "92aa26adee0340058881ac4b30cd244f"; // RIOT_IDS in site/wrangler.jsonc
const KV_KEY = "riot-ids:v1";
// vlravg's pages.dev address, not vlravg.com: the vlravg.com zone runs Bot Fight Mode, which
// challenges every request from GitHub's runners (Microsoft's network, AS8075). Same deployment,
// same API and pacing; the pages.dev host is outside the zone.
const ACCOUNT_API = "https://vlravg1.pages.dev/api/account-by-puuid/";
const ABORT_AFTER = 10; // this many failures before the first success means the API is refusing us
const GAP_MS = { workflow: 2200, site: 3000 };
const MAX_WAITS = 6; // 429 waits per account before giving up on it for this run
const PUUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const dryRun = process.argv.includes("--dry-run");
const limitAt = process.argv.indexOf("--limit");
const limit = limitAt > 0 ? Number(process.argv[limitAt + 1]) : Infinity; // for trying it out
const token = process.env.CLOUDFLARE_KV_TOKEN;
if (!token && !dryRun) throw new Error("CLOUDFLARE_KV_TOKEN is not set");

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const kvUrl = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT_ID}/storage/kv/namespaces/${NAMESPACE_ID}/values/${encodeURIComponent(KV_KEY)}`;

async function readStore() {
  if (!token) return { updatedAt: null, accounts: {} };
  const res = await fetch(kvUrl, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 404) return { updatedAt: null, accounts: {} };
  if (!res.ok) throw new Error(`KV read HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

async function writeStore(map) {
  const res = await fetch(kvUrl, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "text/plain" },
    body: JSON.stringify(map),
  });
  if (!res.ok) throw new Error(`KV write HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

// { name, tag } | { limited: retryAfterMs } | null
let lastProblem = "";
async function lookup(puuid, pool) {
  try {
    const res = await fetch(ACCOUNT_API + puuid, {
      headers: { Accept: "application/json", "User-Agent": "prodex-riot-ids", ...(pool === "workflow" ? { "X-Name-Lookup": "teammate" } : {}) },
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 429) {
      const body = await res.json().catch(() => ({}));
      return { limited: Math.min(Math.max(Number(body.retryAfterMs) || 5000, 1000), 60000) };
    }
    if (!res.ok) {
      lastProblem = `HTTP ${res.status} ${res.headers.get("content-type") || ""}`.trim();
      if (res.status !== 404) console.warn(`lookup ${puuid}: ${lastProblem}`);
      return null;
    }
    const account = (await res.json().catch(() => null))?.data;
    if (account?.name && account?.tag && String(account.puuid || "").toLowerCase() === puuid) return { name: account.name, tag: account.tag };
    lastProblem = "no Riot ID in the answer";
  } catch (err) {
    lastProblem = err.message;
    console.warn(`lookup ${puuid}: ${err.message}`);
  }
  return null;
}

const players = JSON.parse(readFileSync(new URL("../players.json", import.meta.url), "utf8"));
const puuids = [...new Set(players.flatMap((p) => (p.accounts || []).map((a) => String(a.puuid).toLowerCase())))].filter((id) => PUUID_RE.test(id));

const map = await readStore();
map.accounts ||= {};
const listed = new Set(puuids);
let removed = 0;
for (const id of Object.keys(map.accounts)) if (!listed.has(id)) { delete map.accounts[id]; removed++; }

// unresolved first, then the longest since checked
const order = [...puuids].slice(0, limit).sort((a, b) => !!map.accounts[a]?.name - !!map.accounts[b]?.name || (map.accounts[a]?.checkedAt || 0) - (map.accounts[b]?.checkedAt || 0));

let pool = "workflow", resolved = 0, changed = 0, failed = 0, skipped = 0;
for (const [i, id] of order.entries()) {
  let r = null;
  for (let waits = 0; waits <= MAX_WAITS; waits++) {
    r = await lookup(id, pool);
    if (!r?.limited) break;
    if (pool === "workflow") { pool = "site"; console.log(`workflow key busy at ${i}/${order.length}; continuing on the site key`); continue; }
    await sleep(r.limited);
  }
  const before = map.accounts[id];
  if (r?.limited) { skipped++; }
  else if (r) {
    if (before?.name !== r.name || before?.tag !== r.tag) changed++;
    map.accounts[id] = { name: r.name, tag: r.tag, checkedAt: Date.now() };
    resolved++;
  } else {
    map.accounts[id] = { ...before, failedAt: Date.now() }; // keep the last known Riot ID
    failed++;
    // Stop before writing anything if vlravg refuses every request (a block, an outage): the
    // stored IDs stay as they were and the run shows as failed instead of "success, 0 resolved".
    if (!resolved && failed >= ABORT_AFTER) throw new Error(`vlravg refused the first ${failed} lookups (last: ${lastProblem}); nothing written`);
  }
  if ((i + 1) % 50 === 0) console.log(`${i + 1}/${order.length} looked up`);
  await sleep(GAP_MS[pool]);
}

map.updatedAt = new Date().toISOString();
const known = puuids.filter((id) => map.accounts[id]?.name && map.accounts[id]?.tag).length;
const summary = `Riot IDs: ${resolved} resolved (${changed} changed), ${failed} failed, ${skipped} rate-limited, ${removed} removed; ${known}/${puuids.length} known${pool === "site" ? " (finished on vlravg's site key)" : ""}.`;
if (dryRun) console.log("dry run, not written");
else await writeStore(map);
console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");
// Most lookups failing is worth a red run, even though what did resolve was saved.
if (failed > resolved) { console.error(`More lookups failed than resolved (last: ${lastProblem})`); process.exitCode = 1; }
