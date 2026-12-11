export const REGIONS = ["Americas", "EMEA", "Pacific", "China"];

// accents dropped, case-insensitive (same folding as the repo's handle check)
export const fold = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("en");

export const prepare = (players) =>
  players.map((p) => ({ ...p, _handle: fold(p.handle), _team: fold(p.team), _code: fold(p.teamCode) }));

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
export function filterPlayers(players, { query, region, partnersOnly }) {
  const term = fold(query.trim());
  const out = [];
  for (const p of players) {
    if (region && p.region !== region) continue;
    if (partnersOnly && !p.teamCode) continue;
    const s = score(p, term);
    if (s != null) out.push([s, p]);
  }
  out.sort((a, b) => a[0] - b[0] || (term ? 0 : !a[1].teamCode - !b[1].teamCode) || a[1]._handle.localeCompare(b[1]._handle));
  return out.map((x) => x[1]);
}
