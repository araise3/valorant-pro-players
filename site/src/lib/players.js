import peaks from "@/lib/peaks.json";

export const REGIONS = ["Americas", "EMEA", "Pacific", "China"];

// accents dropped, case-insensitive (same folding as the repo's handle check)
export const fold = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("en");

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
export function countryName(code) {
  if (!code) return "Unknown country";
  try { return regionNames.of(code.toUpperCase()) || code.toUpperCase(); } catch { return code.toUpperCase(); }
}

// Highest peak across a player's accounts: tier first, then RR. null when none is on record.
function peakOf(p) {
  let best = null;
  for (const a of p.accounts || []) {
    const pk = peaks.accounts[String(a.puuid).toLowerCase()];
    if (pk && (!best || pk.tier > best.tier || (pk.tier === best.tier && (pk.rr ?? -1) > (best.rr ?? -1)))) best = pk;
  }
  return best;
}

export const prepare = (players) =>
  players.map((p) => ({
    ...p,
    countryCode: p.countryCode ? p.countryCode.toUpperCase() : null,
    peak: peakOf(p),
    _handle: fold(p.handle),
    _team: fold(p.team),
    _code: fold(p.teamCode),
  }));

// lower is better; null = no match
function score(p, term) {
  if (!term) return 0;
  const h = p._handle;
  if (h === term) return 0;
  if (h.startsWith(term)) return 1;
  if (h.includes(term)) return 2;
  if (p._team.startsWith(term) || p._code === term) return 3;
  if (p._team.includes(term)) return 4;
  return null;
}

// Best match first; with no search, VCT partner players first, then by handle.
export function filterPlayers(players, { query, region, country, partnersOnly }) {
  const term = fold(query.trim());
  const out = [];
  for (const p of players) {
    if (region && p.region !== region) continue;
    if (country && p.countryCode !== country) continue;
    if (partnersOnly && !p.partner) continue;
    const s = score(p, term);
    if (s != null) out.push([s, p]);
  }
  out.sort((a, b) => a[0] - b[0] || (term ? 0 : !a[1].partner - !b[1].partner) || a[1]._handle.localeCompare(b[1]._handle));
  return out.map((x) => x[1]);
}

// VCT partner teams with their players, by region then name. A search matches the team or any player.
// Other teams show in the players table only: there are too many to make a useful page of cards.
export function teamsOf(players, { query, region, country }) {
  const term = fold(query.trim());
  const byCode = new Map();
  for (const p of players) {
    if (!p.partner) continue;
    if (!byCode.has(p.teamCode)) byCode.set(p.teamCode, { code: p.teamCode, name: p.team, region: p.region, players: [] });
    byCode.get(p.teamCode).players.push(p);
  }
  const teams = [];
  for (const t of byCode.values()) {
    if (region && t.region !== region) continue;
    if (country) t.players = t.players.filter((p) => p.countryCode === country);
    if (!t.players.length) continue;
    if (term && !fold(t.name).includes(term) && fold(t.code) !== term && !t.players.some((p) => p._handle.includes(term))) continue;
    t.players.sort((a, b) => a._handle.localeCompare(b._handle));
    teams.push(t);
  }
  return teams.sort((a, b) => REGIONS.indexOf(a.region) - REGIONS.indexOf(b.region) || a.name.localeCompare(b.name));
}

// [{ code, name, count }] for the country picker, most players first
export function countriesOf(players) {
  const counts = new Map();
  for (const p of players) if (p.countryCode) counts.set(p.countryCode, (counts.get(p.countryCode) || 0) + 1);
  return [...counts].map(([code, count]) => ({ code, name: countryName(code), count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
