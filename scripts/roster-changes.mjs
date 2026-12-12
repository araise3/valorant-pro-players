// Brings every listed pro's team up to date from Rostermania and Liquipedia, and proposes the
// changes. Run weekly by the "Rosters" workflow, which opens a PR.
//   node scripts/roster-changes.mjs                  print the changes
//   node scripts/roster-changes.mjs --write          also apply them to players.json
//   node scripts/roster-changes.mjs --report pr.md   also write a Markdown report (the PR body)
//   --rostermania <file>                              Rostermania's data file (default ../rostermania/data/rostermania.json)
//
// Rostermania (araise3/rostermania) decides for every team it tracks, rumours included, as the list
// does; Liquipedia fills in the rest and never overrides a Rostermania team.
//
// Liquipedia records every move as a {{Transfer Row}} on monthly pages ("Player Transfers/2026/
// November"); its team lineups are built from the same rows. A pro's current team is the team their
// latest row moves them to: none if that row ends without a team, or moves them into a staff role.
// About 200 pages, read 50 at a time, 2.5 s apart: well within Liquipedia's API rules.
//
// Pros are matched to rows by handle, and by country when two Liquipedia players share a handle; a
// pro still matched to more than one is left alone and reported, unless LIQUIPEDIA_PAGES pins
// their page. A team already on the list keeps
// its name, code and region; a new one takes Liquipedia's short name as its code (or one made from
// its name when that is taken; edit it in players.json and the next run keeps it) and the region
// most of its listed players come from. Pros in a partner team's lineup
// who are not on the list are reported, not added: an entry needs a PUUID.
// Roster data © Liquipedia contributors, CC BY-SA 3.0.
import { readFileSync, writeFileSync } from 'node:fs';
import { fold, canonicalize, serialize, validate, PARTNER_TEAMS } from './lib.mjs';

const API = 'https://liquipedia.net/valorant/api.php';
// Liquipedia's API rules: identify the project and a way to reach it.
const UA = 'prodex-rosters/1.0 (https://github.com/araise3/prodex)';
const GAP_MS = 2_500;
// Partner team names used here that differ from Liquipedia's.
const OUR_NAME = { 'Gen.G Esports': 'Gen.G', 'JD Gaming': 'JDG Esports', 'XLG Esports': 'Xi Lai Gaming' };
// Rows give a role only when it is not "player"; these still mean a player of the team. Any other
// role (coach, analyst, Head of Data, translator, …) means staff.
const PLAYING = /^(substitute|sub|inactive|stand-?in|loan(ed)?|on loan|trial|two-way|captain|igl)$/i;
const isStaff = role => !!role && !PLAYING.test(role.trim());
// Pros whose handle several Liquipedia players share: their own page, as transfer rows link it.
// Several pages when rows link one player under more than one name; null when the pro has no
// Liquipedia page, so the run skips them without a note.
const LIQUIPEDIA_PAGES = {
  hiro: ['Hiro', 'Hiro (Dutch player)'], // Emirhan Kat (hiro#luna, EU)
  RgLM: ['RgLM', 'RgLm'], // Matheus Rodigoli
  Levi: null, // Alessandro Di Tomo
  will: ['Will'], // William Cheng
  AAK: ['AakRR'], // 施叶凯 (cuba#1200)
  hfmi0dzjc9: ['Zjc'], // Zjc on Liquipedia (SEMIFORMALPLAYER#noob)
};

const args = process.argv.slice(2);
const write = args.includes('--write');
const reportPath = args.includes('--report') ? args[args.indexOf('--report') + 1] : null;
// Rostermania's data file (araise3/rostermania, data/rostermania.json): the workflow checks it out;
// locally it defaults to a rostermania checkout next to this repository.
const rostermaniaPath = args.includes('--rostermania') ? args[args.indexOf('--rostermania') + 1] : new URL('../../rostermania/data/rostermania.json', import.meta.url);
const path = new URL('../players.json', import.meta.url);
const sleep = ms => new Promise(r => setTimeout(r, ms));

let lastCall = 0;
async function api(params) {
  const wait = lastCall + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  const body = new URLSearchParams({ format: 'json', ...params });
  for (let attempt = 1; ; attempt++) {
    lastCall = Date.now();
    const res = await fetch(API, { method: 'POST', body, headers: { 'User-Agent': UA, 'Accept-Encoding': 'gzip' }, signal: AbortSignal.timeout(90_000) });
    if (res.status === 429 && attempt < 4) { await sleep(30_000 * attempt); continue; } // Liquipedia asks us to slow down
    if (!res.ok) throw new Error(`Liquipedia HTTP ${res.status}`);
    const json = await res.json();
    if (json.error) throw new Error(`Liquipedia: ${json.error.info || json.error.code}`);
    return json;
  }
}

// ---- read the transfer pages ----
const titles = [];
for (let cont = {}; ;) {
  const j = await api({ action: 'query', list: 'allpages', apprefix: 'Player Transfers/', aplimit: '500', ...cont });
  titles.push(...j.query.allpages.map(p => p.title));
  if (!j.continue) break;
  cont = { apcontinue: j.continue.apcontinue };
}
const pages = new Map(); // title -> wikitext
for (let i = 0; i < titles.length; i += 50) {
  const batch = titles.slice(i, i + 50);
  // MediaWiki returns as many page texts as fit in one answer and continues with the rest.
  for (let cont = {}; ;) {
    const j = await api({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: batch.join('|'), ...cont });
    for (const p of Object.values(j.query.pages)) {
      const text = p.revisions?.[0]?.slots?.main?.['*'];
      if (text) pages.set(p.title, text);
    }
    if (!j.continue?.rvcontinue) break;
    cont = { rvcontinue: j.continue.rvcontinue, continue: j.continue.continue };
  }
  console.error(`read ${Math.min(i + 50, titles.length)}/${titles.length} transfer pages`);
}
if (pages.size < titles.length * 0.9) throw new Error(`Only ${pages.size} of ${titles.length} transfer pages had text`);

// ---- parse {{Transfer Row}} ----
function splitTop(s) {
  const parts = []; let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if (two === '}}' || two === ']]') { depth--; cur += two; i++; continue; }
    if (s[i] === '|' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += s[i];
  }
  parts.push(cur);
  return parts;
}
function* templates(text, name) {
  const re = new RegExp('\\{\\{\\s*' + name + '\\s*\\|', 'gi'); let m;
  while ((m = re.exec(text))) {
    let depth = 1, i = m.index + 2;
    for (; i < text.length && depth; i++) {
      if (text.startsWith('{{', i)) { depth++; i++; } else if (text.startsWith('}}', i)) { depth--; i++; }
    }
    yield text.slice(m.index + 2, i - 2);
  }
}
const named = inner => {
  const out = {};
  for (const p of splitTop(inner).slice(1)) {
    const eq = p.indexOf('=');
    if (eq > 0) out[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim();
  }
  return out;
};
const strip = s => String(s || '').replace(/<!--[\s\S]*?-->/g, '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').trim();
// "Dani (Canadian player)" -> "dani"
const keyOf = s => fold(String(s).replace(/\s*\([^)]*\)\s*$/, '').trim());
// MediaWiki titles: "_" is a space and the first letter's case does not matter.
const pageKey = s => String(s).trim().replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
// "2026-11-30", "2026-11-", "2026-11-??" -> sortable "2026-11-30" / "2026-11-00"
const dateOf = s => { const m = /^(\d{4})-?(\d{2})?-?(\d{2})?/.exec(strip(s)); return m ? `${m[1]}-${m[2] || '00'}-${m[3] || '00'}` : '0000-00-00'; };

const moves = new Map(); // handle key -> [{ person, flag, date, seq, to, role, page }]
let seq = 0, rows = 0;
for (const [title, raw] of pages) {
  const text = raw.replace(/<!--[\s\S]*?-->/g, ''); // the page's commented-out row templates
  for (const inner of templates(text, 'Transfer Row')) {
    const a = named(inner);
    rows++;
    const date = dateOf(a.date);
    const to = strip(a.team2) || null;
    const role = strip(a.role2);
    for (let n = 1; n <= 12; n++) {
      const sfx = n === 1 ? '' : String(n);
      const name = strip(a['name' + sfx]);
      if (!name) continue;
      // MediaWiki titles: first letter case-insensitive, "_" is a space.
      const shown = (strip(a['link' + sfx]) || name).replace(/_/g, ' '); // as written, for reports
      const person = pageKey(shown);
      const flag = strip(a['flag' + sfx]).toLowerCase() || null;
      const move = { person, shown, flag, date, seq: seq++, to, role, page: title };
      for (const k of new Set([keyOf(name), keyOf(person)])) {
        if (!moves.has(k)) moves.set(k, []);
        moves.get(k).push(move);
      }
    }
  }
}
console.error(`${rows} transfer rows`);

// ---- each pro's current team ----
// Liquipedia flags are mostly ISO codes; a few differ.
const FLAG_OF = { gb: 'uk' };
const players = JSON.parse(readFileSync(path, 'utf8'));
const latest = list => [...list].sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : x.seq - y.seq))[0]; // pages list newest first

// Names that differ only in capitals ("Buld", "BULD") are often one player whose page redirects:
// follow the redirects of every person sharing a listed pro's handle (a request per 50 names).
const canonical = new Map(); // person -> page title
{
  const shared = new Set();
  for (const p of players) {
    const people = new Set((moves.get(keyOf(p.handle)) || []).map(m => m.person));
    if (people.size > 1) for (const x of people) shared.add(x);
  }
  const names = [...shared];
  for (let i = 0; i < names.length; i += 50) {
    const j = await api({ action: 'query', titles: names.slice(i, i + 50).join('|'), redirects: '1' });
    const hop = new Map([...(j.query.normalized || []), ...(j.query.redirects || [])].map(r => [r.from, r.to]));
    for (const n of names.slice(i, i + 50)) { let t = n; for (let k = 0; k < 4 && hop.has(t); k++) t = hop.get(t); canonical.set(n, t); }
  }
  for (const list of moves.values()) for (const m of list) {
    const to = canonical.get(m.person);
    if (to && to !== m.person) { m.person = to; m.shown = to; }
  }
}

// ---- Rostermania: VCT rosters kept by hand, which win over Liquipedia for every team they track ----
const rm = JSON.parse(readFileSync(rostermaniaPath, 'utf8'));
if (!Array.isArray(rm.teams) || !Array.isArray(rm.entries) || !rm.entries.length) throw new Error(`${rostermaniaPath} has no Rostermania teams or entries`);
const RM_REGION = { AMER: 'Americas', EMEA: 'EMEA', APAC: 'Pacific', CN: 'China' };
const rmTeam = new Map(rm.teams.map(t => [t.code, t]));
const trackedName = new Set(rm.teams.map(t => fold(t.name)));
const newest = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.loggedAt).localeCompare(String(a.loggedAt));
const rmByName = new Map(); // fold(name) -> entries
for (const e of rm.entries) if (e.name && rmTeam.has(e.team)) {
  const k = fold(e.name);
  if (!rmByName.has(k)) rmByName.set(k, []);
  rmByName.get(k).push(e);
}
// Someone is on a team while their newest entry there is not a leave. Rumours count both ways, as
// on the list: a rumoured join puts them on the team, a rumoured leave takes them off. Several
// teams: the newest entry wins.
const onTeam = e => e.status !== 'leave';
function rostermaniaState(entries) {
  const lastPerTeam = new Map();
  for (const e of [...entries].sort(newest)) if (!lastPerTeam.has(e.team)) lastPerTeam.set(e.team, e);
  const on = [...lastPerTeam.values()].filter(onTeam).sort(newest)[0];
  if (on) return { entry: on, code: on.kind === 'player' ? on.team : null };
  const last = [...entries].sort(newest)[0];
  return { entry: last, code: null, leftOn: last.date || '' };
}
const rmOf = p => {
  let list = rmByName.get(fold(p.handle));
  if (!list) return null;
  if (p.countryCode && new Set(list.map(e => e.country)).size > 1) {
    const same = list.filter(e => e.country === p.countryCode);
    if (same.length) list = same;
  }
  return rostermaniaState(list);
};

// ---- Liquipedia: each pro's transfer rows ----
const ambiguous = [];
const pinMisses = []; // pinned pages that have no transfer rows
function rowsOf(p) {
  let list = moves.get(keyOf(p.handle)) || [];
  if (Object.hasOwn(LIQUIPEDIA_PAGES, p.handle)) {
    const pages = LIQUIPEDIA_PAGES[p.handle];
    if (pages === null) return [];
    const mine = new Set([pages].flat().map(x => canonical.get(pageKey(x)) || pageKey(x)));
    // The page may go by another name than the handle (AAK is "AakRR"): look under both.
    list = [...new Set([list, ...[pages].flat().map(x => moves.get(keyOf(x)) || [])].flat())].filter(m => mine.has(m.person));
    if (!list.length) pinMisses.push({ handle: p.handle, pages: [pages].flat() });
    return list;
  }
  if (!list.length) return [];
  let people = new Set(list.map(m => m.person));
  // Several Liquipedia players share this handle: keep the one from the pro's country. Rows often
  // carry no flag, so the flag picks the person and all of that person's rows count.
  if (people.size > 1 && p.countryCode) {
    const flag = FLAG_OF[p.countryCode.toLowerCase()] || p.countryCode.toLowerCase();
    const theirs = new Set(list.filter(m => m.flag === flag).map(m => m.person));
    if (theirs.size === 1) { list = list.filter(m => theirs.has(m.person)); people = theirs; }
  }
  if (people.size > 1) { ambiguous.push({ handle: p.handle, people: [...people] }); return []; }
  return list;
}
const lpLatest = new Map(); // player -> newest Liquipedia row
for (const p of players) { const list = rowsOf(p); if (list.length) lpLatest.set(p, latest(list)); }

// ---- team names, codes, regions ----
// Rows name teams by their template key ("drg", "jd gaming"). Liquipedia's own templates give each
// key's full name ({{TeamName}}) and short name ({{TeamShort}}, e.g. DRG): expanded for all keys in
// a few requests, 30 s apart like other rendering calls.
const teamMeta = new Map(); // fold(key) -> { name, short }
{
  const keys = [...new Set([...lpLatest.values()].map(m => m.to).filter(Boolean))];
  for (let i = 0; i < keys.length; i += 100) {
    if (i) await sleep(30_000);
    const batch = keys.slice(i, i + 100).filter(k => !/[{}|\[\]<>@]/.test(k));
    const text = batch.map(k => `@@${k}@@{{TeamName|${k}}}@@{{TeamShort|${k}}}`).join('\n');
    const j = await api({ action: 'expandtemplates', prop: 'wikitext', title: 'Main Page', text });
    for (const line of j.expandtemplates.wikitext.split('\n')) {
      const [, key, name, short] = line.split('@@');
      if (!key) continue;
      const shortName = /team-template-text">\[\[[^|\]]*\|([^\]]+)\]\]/.exec(short || '')?.[1];
      // An unknown key expands to nothing useful: no short name, or the template's error text.
      if (shortName && name && !/template|error/i.test(name)) teamMeta.set(fold(key), { name: name.trim(), short: shortName.trim() });
    }
  }
}
const displayName = key => teamMeta.get(fold(key))?.name || (/[A-Z]/.test(key) ? key : key.replace(/\b\p{L}/gu, c => c.toUpperCase()));
const known = new Map(); // fold(team) -> { name, code, region }
for (const p of players) if (p.team) known.set(fold(p.team), { name: p.team, code: p.teamCode, region: p.region });
for (const t of rm.teams) known.set(fold(t.name), { name: t.name, code: t.code, region: RM_REGION[t.region] ?? null });
const ourName = new Map(Object.entries(OUR_NAME).map(([lp, ours]) => [fold(lp), ours]));
const resolveName = key => { const lp = displayName(key); return ourName.get(fold(lp)) || known.get(fold(lp))?.name || known.get(fold(key))?.name || lp; };
const isTracked = key => trackedName.has(fold(resolveName(key)));
const usedCodes = new Set([...known.values()].map(t => t.code.toUpperCase()));
const GENERIC = new Set(['esports', 'e-sports', 'esport', 'gaming', 'club', 'gg', 'team']);
// Liquipedia's short name when it is free and fits (1-6 letters or digits); otherwise one made from
// the name: "Eternal Fire" -> EF, or ETF when EF is taken; "Beşiktaş Esports" -> BES.
function newCode(name, short) {
  const lpCode = String(short || '').normalize('NFKD').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (/^[A-Z0-9]{1,6}$/.test(lpCode) && !usedCodes.has(lpCode)) { usedCodes.add(lpCode); return lpCode; }
  const words = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
  const core = words.filter(w => !GENERIC.has(w.toLowerCase()));
  const use = core.length ? core : words;
  const initials = use.map(w => w[0]).join('');
  const candidates = use.length >= 2
    ? [initials, use[0].slice(0, 2) + use.slice(1).map(w => w[0]).join(''), use[0].slice(0, 3), use.join('').slice(0, 4)]
    : [use[0]?.length <= 6 ? use[0] : null, use[0]?.slice(0, 3), use[0]?.slice(0, 4)];
  const fit = c => String(c || '').toUpperCase().slice(0, 6);
  let code = candidates.map(fit).find(c => c && !usedCodes.has(c));
  for (let i = 2; !code; i++) { const c = fit(candidates.find(Boolean) || 'TEAM').slice(0, 5) + i; if (!usedCodes.has(c)) code = c; }
  usedCodes.add(code);
  return code;
}

// ---- each pro's current team ----
// Rostermania decides for anyone it has: their team, or none once they left (then a later
// Liquipedia move to a team Rostermania does not track can give them one). Liquipedia decides for
// the rest, except that it never puts a pro on, or takes one off, a team Rostermania tracks.
const current = new Map(); // player -> { team: our name|null, lpKey?, source }
for (const p of players) {
  const r = rmOf(p);
  const m = lpLatest.get(p);
  const lpTeam = m && m.to && !isStaff(m.role) ? m.to : null;
  if (r?.code) { current.set(p, { team: rmTeam.get(r.code).name, source: { rm: r.entry } }); continue; }
  if (r) {
    const later = m && m.date > r.leftOn && lpTeam && !isTracked(lpTeam);
    current.set(p, later ? { team: resolveName(lpTeam), lpKey: lpTeam, source: { lp: m } } : { team: null, source: { rm: r.entry } });
    continue;
  }
  if (!m) continue;
  if (p.team && trackedName.has(fold(p.team))) continue; // Rostermania's team, though it has no entry for them
  if (lpTeam && isTracked(lpTeam)) continue;
  current.set(p, { team: lpTeam ? resolveName(lpTeam) : null, lpKey: lpTeam, source: { lp: m } });
}

// New teams: region = most common baseRegion among the listed pros moving there.
const membersOf = new Map();
const shortOf = new Map(); // our name -> Liquipedia short name
for (const [p, c] of current) if (c.team) {
  if (c.lpKey && teamMeta.get(fold(c.lpKey))?.short) shortOf.set(c.team, teamMeta.get(fold(c.lpKey)).short);
  if (!membersOf.has(c.team)) membersOf.set(c.team, []);
  membersOf.get(c.team).push(p);
}
const teamInfo = new Map(); // our name -> { code, region }
for (const [name, members] of membersOf) {
  const k = known.get(fold(name));
  if (k) { teamInfo.set(name, { code: k.code, region: k.region }); continue; }
  const counts = new Map();
  for (const m of members) if (m.baseRegion) counts.set(m.baseRegion, (counts.get(m.baseRegion) || 0) + 1);
  const region = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  teamInfo.set(name, { code: newCode(name, shortOf.get(name)), region });
}
const listedTeams = new Set(players.filter(p => p.team).map(p => fold(p.team)));

// ---- apply ----
const changes = [];
const next = players.map(p => {
  const c = current.get(p);
  if (!c) return p;
  const info = c.team ? teamInfo.get(c.team) : null;
  const region = info ? (info.region ?? p.baseRegion) : p.baseRegion;
  const code = info ? info.code : null;
  if (c.team === p.team && code === p.teamCode && region === p.region) return p;
  changes.push({ handle: p.handle, from: p.team, to: c.team, code, isNew: !!c.team && !listedTeams.has(fold(c.team)), source: c.source });
  return { ...p, team: c.team, teamCode: code, region };
});

// Players on a Rostermania partner roster who are not on the list.
const listed = new Set(players.map(p => fold(p.handle)));
const unlisted = [];
for (const [k, entries] of rmByName) {
  if (listed.has(k)) continue;
  const r = rostermaniaState(entries);
  if (r.code && rmTeam.get(r.code).partner) unlisted.push({ name: r.entry.name, team: rmTeam.get(r.code).name, entry: r.entry });
}
const rmPartners = new Set(rm.teams.filter(t => t.partner).map(t => t.code));
const partnerDiff = [...[...rmPartners].filter(c => !PARTNER_TEAMS.has(c)).map(c => `${c} is a partner on Rostermania`), ...[...PARTNER_TEAMS].filter(c => !rmPartners.has(c)).map(c => `${c} is not a partner on Rostermania`)];

const problems = validate(next);
if (problems.length) throw new Error(`The changes would make players.json invalid:\n${problems.slice(0, 20).join('\n')}`);
if (write && changes.length) writeFileSync(path, serialize(canonicalize(next)), 'utf8');

// ---- report ----
const shownOf = new Map(); // person -> the name their newest row writes
for (const list of moves.values()) for (const m of list) { const o = shownOf.get(m.person); if (!o || m.date > o.date) shownOf.set(m.person, m); }
for (const [k, m] of shownOf) shownOf.set(k, m.shown);
const lp = (page, label = page) => `[${label}](https://liquipedia.net/valorant/${encodeURIComponent(page.replace(/ /g, '_')).replace(/%2F/g, '/')})`;
const teamText = name => name ?? '*no team*';
const rmCount = players.filter(p => rmOf(p)).length;
const lines = [`Checked ${players.length} pros: ${rmCount} against [Rostermania](https://vctrostermania.com) (${rm.teams.length} teams), the rest against ${rows.toLocaleString('en')} transfers on Liquipedia. Rostermania wins for every team it tracks.`, ''];
const sourceOf = s => {
  if (s.rm) {
    const e = s.rm;
    const what = [e.confirmed !== 'confirmed' ? e.confirmed : '', e.status].filter(Boolean).join(' ');
    return { date: e.date || '', role: e.kind === 'coach' ? (e.role || 'coach') : e.role, link: e.source && /^https?:\/\//.test(e.source) ? `[Rostermania, ${what}](${e.source})` : `Rostermania, ${what}` };
  }
  const m = s.lp;
  return { date: m.date.replace(/-00/g, ''), role: m.role, link: lp(m.page, m.page.replace('Player Transfers/', 'Liquipedia ')) };
};
if (changes.length) {
  lines.push(`### ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}`, '', '| Pro | From | To | Since | Source |', '| --- | --- | --- | --- | --- |');
  for (const c of changes.sort((a, b) => a.handle.localeCompare(b.handle, 'en'))) {
    const to = c.to ? `${c.to} (${c.code}${c.isNew ? ', new' : ''})` : teamText(null);
    const src = sourceOf(c.source);
    const role = src.role ? ` as ${src.role}` : '';
    lines.push(`| ${c.handle} | ${teamText(c.from)} | ${to}${role} | ${src.date} | ${src.link} |`);
  }
  const fresh = [...teamInfo].filter(([name]) => !listedTeams.has(fold(name)) && !trackedName.has(fold(name)));
  if (fresh.length) lines.push('', `New teams from Liquipedia take its short name as their code (${fresh.map(([n, t]) => `${n}: ${t.code}`).join(', ')}). Change one in players.json if it is wrong; the next run keeps it.`);
} else lines.push('No roster changes.');
if (ambiguous.length) {
  lines.push('', `### Not changed: more than one Liquipedia player with this handle (${ambiguous.length})`, '');
  for (const a of ambiguous) lines.push(`- ${a.handle}: ${a.people.map(x => lp(x, shownOf.get(x))).join(', ')}`);
  lines.push('', 'Pin the right page in `LIQUIPEDIA_PAGES` in `scripts/roster-changes.mjs` (or null for a pro with no page).');
}
if (pinMisses.length) {
  lines.push('', `### Not changed: pinned page has no transfers (${pinMisses.length})`, '');
  for (const m of pinMisses) lines.push(`- ${m.handle}: ${m.pages.map(x => lp(x)).join(', ')} (check \`LIQUIPEDIA_PAGES\`; the page may have moved)`);
}
if (unlisted.length) {
  lines.push('', `### On a partner roster on Rostermania but not on the list (${unlisted.length})`, '', 'Their accounts need adding first ([add a player](https://github.com/araise3/prodex/issues/new?template=add-player.yml)); the next run gives them their team.', '');
  for (const u of unlisted.sort((a, b) => a.team.localeCompare(b.team, 'en') || a.name.localeCompare(b.name, 'en'))) {
    const notes = [u.entry.role, u.entry.confirmed !== 'confirmed' ? `${u.entry.confirmed} ${u.entry.status}` : ''].filter(Boolean).join(', ');
    lines.push(`- ${u.name} (${u.team}${notes ? `, ${notes}` : ''})`);
  }
}
if (partnerDiff.length) lines.push('', `**Partner teams differ:** ${partnerDiff.join('; ')}. Update \`PARTNER_TEAMS\` in \`scripts/lib.mjs\`.`);
lines.push('', '<sub>Rosters from [Rostermania](https://vctrostermania.com) and [Liquipedia](https://liquipedia.net/valorant/) (CC BY-SA 3.0). Made by `scripts/roster-changes.mjs`.</sub>');
const report = lines.join('\n') + '\n';
if (reportPath) writeFileSync(reportPath, report, 'utf8');
console.log(report);
if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `changes=${changes.length}\n`, { flag: 'a' });
