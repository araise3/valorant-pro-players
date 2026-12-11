// Pro Trackers: a searchable list of VALORANT pros with links to their tracker.gg profiles.
//
// The player list is this repository's latest release (pro-players.json), so a merged pull request
// shows up on the site within CACHE_SECONDS without a redeploy. The copy of players.json bundled at
// deploy time is the fallback when GitHub can't be reached.
//
// tracker.gg profile URLs need the account's current Riot ID (Name#TAG), which changes on every
// rename, while the list only stores PUUIDs. So the page links /go/<puuid>, which looks up the
// current Riot ID through vlravg and redirects.

import bundled from "../../players.json";

const RELEASE_URL = "https://github.com/araise3/valorant-pro-players/releases/latest/download/pro-players.json";
const ACCOUNT_API = "https://vlravg.com/api/account-by-puuid/";
const CACHE_SECONDS = 600;
const PUUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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
async function riotId(puuid) {
  const { players } = await loadPlayers();
  if (!players.some((p) => (p.accounts || []).some((a) => String(a.puuid).toLowerCase() === puuid))) return { known: false };
  try {
    const res = await fetch(ACCOUNT_API + puuid, {
      headers: { Accept: "application/json" },
      cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 3600, "300-599": 0 } },
    });
    const account = res.ok ? (await res.json())?.data : null;
    if (account?.name && account?.tag && String(account.puuid || "").toLowerCase() === puuid) {
      return { known: true, name: account.name, tag: account.tag };
    }
  } catch (err) {
    console.error("account lookup failed", err);
  }
  return { known: true };
}

const trackerUrl = (name, tag) => `https://tracker.gg/valorant/profile/riot/${encodeURIComponent(`${name}#${tag}`)}/overview`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });

    if (path === "/api/players") {
      const { version, players } = await loadPlayers();
      return json({ version, players }, 200, { "Cache-Control": `public, max-age=${CACHE_SECONDS}` });
    }

    // GET /api/account/<puuid> → { name, tag, tracker }
    const am = path.match(/^\/api\/account\/([0-9a-fA-F-]{36})$/);
    if (am) {
      const puuid = am[1].toLowerCase();
      if (!PUUID_RE.test(puuid)) return json({ error: "unknown account" }, 404);
      const r = await riotId(puuid);
      if (!r.known) return json({ error: "unknown account" }, 404);
      if (!r.name) return json({ error: "lookup failed" }, 503, { "Cache-Control": "no-store" });
      return json({ name: r.name, tag: r.tag, tracker: trackerUrl(r.name, r.tag) }, 200, { "Cache-Control": "public, max-age=3600" });
    }

    // GET /go/<puuid> → 302 to the account's tracker.gg profile
    const gm = path.match(/^\/go\/([0-9a-fA-F-]{36})$/);
    if (gm) {
      const puuid = gm[1].toLowerCase();
      if (!PUUID_RE.test(puuid)) return page(404, "Unknown account.");
      const r = await riotId(puuid);
      if (!r.known) return page(404, "Unknown account.");
      if (!r.name) return page(503, "Couldn't look up this account's Riot ID right now. Try again in a minute.");
      return new Response(null, {
        status: 302,
        headers: { Location: trackerUrl(r.name, r.tag), "Cache-Control": "public, max-age=3600", "X-Robots-Tag": "noindex" },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
