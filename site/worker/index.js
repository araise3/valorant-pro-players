// prodex: a searchable list of VALORANT pros with links to their tracker.gg profiles.
//
// The player list is this repository's latest release (pro-players.json), so a merged pull request
// shows up on the site within CACHE_SECONDS without a redeploy. The copy of players.json bundled at
// deploy time is the fallback when GitHub can't be reached.
//
// tracker.gg profile URLs need the account's current Riot ID (Name#TAG), which changes on every
// rename, while the list only stores PUUIDs. The repo's "Riot IDs" workflow
// (scripts/resolve-riot-ids.mjs) resolves every account every 6 hours and writes the results to KV
// (RIOT_IDS), so lookups cost the same no matter how much traffic the site gets. /api/players hands
// the Riot IDs to the page, which links tracker.gg directly. /go/<puuid> is the fallback for
// accounts not resolved yet: it reads KV and only looks the account up live on a miss.

import bundled from "../../players.json";
import { isPartner } from "../../scripts/lib.mjs";

const RELEASE_URL = "https://github.com/araise3/prodex/releases/latest/download/pro-players.json";
const ACCOUNT_API = "https://vlravg.com/api/account-by-puuid/";
const CACHE_SECONDS = 600;
const PUUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// written by scripts/resolve-riot-ids.mjs (the "Riot IDs" workflow)
const KV_KEY = "riot-ids:v1";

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
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>prodex</title><p style="font:16px system-ui;padding:2rem">${text} <a href="/">Back to prodex</a></p>`,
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
async function storedIds(env) {
  if (memo && Date.now() - memo.at < 60_000) return memo.map;
  let map = null;
  try {
    map = await env.RIOT_IDS.get(KV_KEY, { type: "json", cacheTtl: 300 });
  } catch (err) {
    console.error("KV read failed", err);
  }
  map ||= { updatedAt: null, accounts: {} };
  memo = { at: Date.now(), map };
  return map;
}
const storedFor = (map, puuid) => {
  const e = map.accounts[puuid];
  return e?.name && e?.tag ? e : null;
};

// One live lookup for /go's fallback: { name, tag } | null. An ordinary, cached visitor request.
async function lookup(puuid) {
  try {
    const res = await fetch(ACCOUNT_API + puuid, {
      headers: { Accept: "application/json" },
      cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 3600, "300-599": 0 } },
    });
    const account = res.ok ? (await res.json())?.data : null;
    if (account?.name && account?.tag && String(account.puuid || "").toLowerCase() === puuid) return { name: account.name, tag: account.tag };
  } catch (err) {
    console.error("account lookup failed", err);
  }
  return null;
}

// ---- suggestions ----
// POST /api/suggest files a visitor's suggestion as a GitHub issue in the same shape as the repo's
// "Add a player or account" form, so maintainers triage both in one place. Needs the GITHUB_TOKEN
// secret: a fine-grained token for araise3/prodex with Issues read and write, nothing else.
// Spam: a honeypot field, a minimum time to fill the form, the SUGGEST_LIMIT rate limiter per
// visitor and a daily cap per visitor in KV (keyed by a hash of the IP, never the IP itself).
const ISSUES_API = "https://api.github.com/repos/araise3/prodex/issues";
const DAILY_CAP = 8;
const RIOT_ID = /^[^#\n]{3,16}#[^#\s]{3,5}$/;
const SUGGEST_REGIONS = ["Americas", "EMEA", "Pacific", "China", "Not sure"];

const clip = (v, n) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
// GitHub would notify anyone @mentioned in the issue; a zero-width space after @ prevents that.
const quiet = (s) => s.replace(/@/g, "@\u200b");

async function visitorKey(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const day = new Date().toISOString().slice(0, 10);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${day}:${ip}`));
  return { day, id: [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("") };
}

async function suggest(request, env) {
  const origin = request.headers.get("Origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) return json({ error: "Forbidden" }, 403);
  if (!(request.headers.get("Content-Type") || "").includes("application/json")) return json({ error: "Send JSON." }, 415);
  const raw = await request.text();
  if (raw.length > 8000) return json({ error: "That's too long." }, 413);
  let f;
  try { f = JSON.parse(raw); } catch { return json({ error: "Send JSON." }, 400); }

  // Bots: filled the hidden field, or "filled" the form in under 4 seconds. Look like success.
  if (clip(f.website, 200) || Number(f.elapsedMs) < 4000) return json({ ok: true, issue: null });

  const handle = clip(f.handle, 40);
  const accounts = clip(f.accounts, 400).split("\n").map((l) => l.trim()).filter(Boolean);
  const region = SUGGEST_REGIONS.includes(f.region) ? f.region : null;
  const evidence = clip(f.evidence, 2000);
  if (!handle) return json({ error: "Enter the pro's name." }, 400);
  if (!accounts.length || accounts.length > 5 || accounts.some((a) => !RIOT_ID.test(a) && !PUUID_RE.test(a.toLowerCase()))) {
    return json({ error: "Write each account as Name#TAG, one per line." }, 400);
  }
  if (!region) return json({ error: "Pick a region." }, 400);
  if (evidence.length < 15) return json({ error: "Tell us how you know the account is theirs." }, 400);
  if (!env.GITHUB_TOKEN) return json({ error: "Suggestions are not set up." }, 503, { "Cache-Control": "no-store" });

  const visitor = await visitorKey(request);
  if (env.SUGGEST_LIMIT) {
    const { success } = await env.SUGGEST_LIMIT.limit({ key: visitor.id });
    if (!success) return json({ error: "Too many suggestions." }, 429);
  }
  const capKey = `suggest:${visitor.day}:${visitor.id}`;
  const sent = Number((await env.RIOT_IDS.get(capKey)) || 0);
  if (sent >= DAILY_CAP) return json({ error: "Too many suggestions." }, 429);

  const section = (label, value) => `### ${label}\n\n${value || "_No response_"}`;
  const body = [
    section("Player", quiet(handle)),
    section("Riot ID or PUUID", accounts.map((a) => "`" + a.replace(/`/g, "") + "`").join("\n")),
    section("VCT region", region),
    section("Team", quiet(clip(f.team, 60))),
    section("Country", quiet(clip(f.country, 40))),
    section("How do you know this account is theirs?", quiet(evidence)),
    section("Contact", quiet(clip(f.contact, 60))),
    "---\n<sub>Sent from the prodex site.</sub>",
  ].join("\n\n");

  const res = await fetch(ISSUES_API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "prodex-site",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: `Add: ${handle}`, body, labels: ["add player"] }),
  });
  if (!res.ok) {
    console.error("issue create failed", res.status, (await res.text()).slice(0, 300));
    return json({ error: "Couldn't file the suggestion." }, 502, { "Cache-Control": "no-store" });
  }
  const issue = await res.json();
  await env.RIOT_IDS.put(capKey, String(sent + 1), { expirationTtl: 2 * 86400 });
  return json({ ok: true, issue: { number: issue.number, url: issue.html_url } }, 201);
}

const trackerUrl = (name, tag) => `https://tracker.gg/valorant/profile/riot/${encodeURIComponent(`${name}#${tag}`)}/overview`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path === "/api/suggest") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405, { Allow: "POST" });
      return suggest(request, env);
    }
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });

    // the list, with each account's current Riot ID where the workflow has resolved it, and
    // "partner" set here too, so the bundled fallback (no release yet) carries it like a release
    if (path === "/api/players") {
      const [{ version, players }, map] = await Promise.all([loadPlayers(), storedIds(env)]);
      const withIds = players.map((p) => ({
        ...p,
        partner: isPartner(p),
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

};
