// Pro Trackers: a searchable list of VALORANT pros with links to their tracker.gg profiles.
//
// The player list is this repository's latest release (pro-players.json), so a merged pull request
// shows up on the site within CACHE_SECONDS without a redeploy. The copy of players.json bundled at
// deploy time is the fallback when GitHub can't be reached.
//
// tracker.gg profile URLs need the account's current Riot ID (Name#TAG), which changes on every
// rename, while the list only stores PUUIDs. A cron run every 15 minutes resolves a batch of
// accounts through vlravg and keeps the results in KV (RIOT_IDS), so lookups cost the same no
// matter how much traffic the site gets. /api/players hands the Riot IDs to the page, which links
// tracker.gg directly. /go/<puuid> is the fallback for accounts not resolved yet: it reads KV and
// only looks the account up live on a miss.

import bundled from "../../players.json";

const RELEASE_URL = "https://github.com/araise3/valorant-pro-players/releases/latest/download/pro-players.json";
const ACCOUNT_API = "https://vlravg.com/api/account-by-puuid/";
const CACHE_SECONDS = 600;
const PUUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Scheduled refresh. Its lookups carry X-Name-Lookup: teammate, which vlravg answers from its
// workflow HenrikDev key (30 calls a minute, shared with vlravg's RR collector and teammate names),
// never from the 60-a-minute key its visitors search with. 20 lookups per 15-minute run, 12 s apart:
// ~80 an hour (about 4% of the workflow key) and at most 5 a minute while a run lasts (4 min). That
// is 1,920 a day: ~500 accounts are each re-checked about every MAX_AGE (6 h); with more, the oldest
// go first and a full pass takes longer. A 429 (the pool is busy, e.g. during a collector run) ends
// the run early. Each run stays under the free plan's 50 subrequests and writes KV once.
const KV_KEY = "riot-ids:v1";
const BATCH = 20;
const GAP_MS = 12000;
const MAX_AGE_MS = 6 * 3600 * 1000;
const RETRY_FAILED_MS = 3600 * 1000;

async function loadPlayers() {
  try {
    const res = await fetch(RELEASE_URL, { cf: { cacheEverything: true, cacheTtl: CACHE_SECONDS } });
    if (res.ok) {
      const body = await res.json();
      if (Array.isArray(body.players) && body.players.length) return { version: body.version || null, players: body.players };
    }
    console.error("release fetch HTTP " + res.status);
  } catch (err) {
    console.error("release fetch failed", err);
  }
  return { version: null, players: bundled };
}

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...headers } });

const page = (status, text) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Pro Trackers</title><p style="font:16px system-ui;padding:2rem">${text} <a href="/">Back to Pro Trackers</a></p>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
  );

// Current Riot ID of an account in the list, or null. Only PUUIDs in the list are looked up, so the
// site can't be used to resolve arbitrary players.
async function riotId(env, puuid) {
  const { players } = await loadPlayers();
  if (!players.some((p) => (p.accounts || []).some((a) => String(a.puuid).toLowerCase() === puuid))) return { known: false };
  const stored = storedFor(await storedIds(env), puuid);
  if (stored) return { known: true, name: stored.name, tag: stored.tag };
  const r = await lookup(puuid); // not resolved by the cron yet
  return r?.name ? { known: true, name: r.name, tag: r.tag } : { known: true };
}

// ---- stored Riot IDs ----
// { updatedAt, accounts: { [puuid]: { name, tag, checkedAt, failedAt? } } }. KV's edge cache plus a
// short in-memory copy keep reads low even under heavy traffic.
let memo = null; // { at, map }
async function storedIds(env, { fresh = false } = {}) {
  if (!fresh && memo && Date.now() - memo.at < 60_000) return memo.map;
  let map = null;
  try {
    map = await env.RIOT_IDS.get(KV_KEY, fresh ? { type: "json" } : { type: "json", cacheTtl: 300 });
  } catch (err) {
    console.error("KV read failed", err);
  }
  map ||= { updatedAt: null, accounts: {} };
  if (!fresh) memo = { at: Date.now(), map };
  return map;
}
const storedFor = (map, puuid) => {
  const e = map.accounts[puuid];
  return e?.name && e?.tag ? e : null;
};

// One live lookup: { name, tag } | { limited: true } | null. scheduled: from the cron refresh, so it is
// uncached and on vlravg's workflow pool; /go's fallback lookups stay ordinary visitor requests.
async function lookup(puuid, { scheduled = false } = {}) {
  const cache = !scheduled;
  try {
    const res = await fetch(ACCOUNT_API + puuid, {
      headers: { Accept: "application/json", ...(scheduled ? { "X-Name-Lookup": "teammate" } : {}) },
      ...(cache ? { cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 3600, "300-599": 0 } } } : {}),
    });
    if (res.status === 429) return { limited: true };
    const account = res.ok ? (await res.json())?.data : null;
    if (account?.name && account?.tag && String(account.puuid || "").toLowerCase() === puuid) return { name: account.name, tag: account.tag };
  } catch (err) {
    console.error("account lookup failed", err);
  }
  return null;
}

async function refresh(env) {
  const { players } = await loadPlayers();
  const puuids = [...new Set(players.flatMap((p) => (p.accounts || []).map((a) => String(a.puuid).toLowerCase())))].filter((id) => PUUID_RE.test(id));
  const map = await storedIds(env, { fresh: true });
  const now = Date.now();
  const listed = new Set(puuids);
  let changed = false;
  for (const id of Object.keys(map.accounts)) if (!listed.has(id)) { delete map.accounts[id]; changed = true; }

  // never resolved first, then the stalest; failures wait an hour before another try
  const due = puuids
    .map((id) => ({ id, e: map.accounts[id] }))
    .filter(({ e }) => !e || (now - (e.checkedAt || 0) > MAX_AGE_MS && now - (e.failedAt || 0) > RETRY_FAILED_MS))
    .sort((a, b) => !!a.e?.name - !!b.e?.name || (a.e?.checkedAt || 0) - (b.e?.checkedAt || 0))
    .slice(0, BATCH);

  let resolved = 0, failed = 0, limited = false;
  for (const { id, e } of due) {
    const r = await lookup(id, { scheduled: true });
    if (r?.limited) { limited = true; break; } // back off until the next run
    if (r) { map.accounts[id] = { name: r.name, tag: r.tag, checkedAt: Date.now() }; resolved++; }
    else { map.accounts[id] = { ...e, failedAt: Date.now() }; failed++; } // keep the last known Riot ID
    changed = true;
    await new Promise((ok) => setTimeout(ok, GAP_MS));
  }
  if (changed) {
    map.updatedAt = new Date().toISOString();
    await env.RIOT_IDS.put(KV_KEY, JSON.stringify(map));
  }
  const known = puuids.filter((id) => storedFor(map, id)).length;
  console.log(`riot-id refresh: ${due.length} due, ${resolved} resolved, ${failed} failed${limited ? ", rate-limited (stopped)" : ""}; ${known}/${puuids.length} accounts known`);
}

const trackerUrl = (name, tag) => `https://tracker.gg/valorant/profile/riot/${encodeURIComponent(`${name}#${tag}`)}/overview`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });

    // the list, with each account's current Riot ID where the cron has resolved it
    if (path === "/api/players") {
      const [{ version, players }, map] = await Promise.all([loadPlayers(), storedIds(env)]);
      const withIds = players.map((p) => ({
        ...p,
        accounts: (p.accounts || []).map((a) => {
          const e = storedFor(map, String(a.puuid).toLowerCase());
          return e ? { ...a, riotId: `${e.name}#${e.tag}` } : a;
        }),
      }));
      return json({ version, riotIdsUpdatedAt: map.updatedAt, players: withIds }, 200, { "Cache-Control": `public, max-age=${CACHE_SECONDS}` });
    }

    // GET /api/account/<puuid> → { name, tag, tracker }
    const am = path.match(/^\/api\/account\/([0-9a-fA-F-]{36})$/);
    if (am) {
      const puuid = am[1].toLowerCase();
      if (!PUUID_RE.test(puuid)) return json({ error: "unknown account" }, 404);
      const r = await riotId(env, puuid);
      if (!r.known) return json({ error: "unknown account" }, 404);
      if (!r.name) return json({ error: "lookup failed" }, 503, { "Cache-Control": "no-store" });
      return json({ name: r.name, tag: r.tag, tracker: trackerUrl(r.name, r.tag) }, 200, { "Cache-Control": "public, max-age=3600" });
    }

    // GET /go/<puuid> → 302 to the account's tracker.gg profile
    const gm = path.match(/^\/go\/([0-9a-fA-F-]{36})$/);
    if (gm) {
      const puuid = gm[1].toLowerCase();
      if (!PUUID_RE.test(puuid)) return page(404, "Unknown account.");
      const r = await riotId(env, puuid);
      if (!r.known) return page(404, "Unknown account.");
      if (!r.name) return page(503, "Couldn't look up this account's Riot ID right now. Try again in a minute.");
      return new Response(null, {
        status: 302,
        headers: { Location: trackerUrl(r.name, r.tag), "Cache-Control": `public, max-age=${CACHE_SECONDS}`, "X-Robots-Tag": "noindex" },
      });
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(refresh(env));
  },
};
