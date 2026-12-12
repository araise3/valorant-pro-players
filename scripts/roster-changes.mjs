// Brings every listed pro's team up to date from Liquipedia's transfer pages, and proposes the
// changes. Run weekly by the "Rosters" workflow, which opens a PR.
//   node scripts/roster-changes.mjs                  print the changes
//   node scripts/roster-changes.mjs --write          also apply them to players.json
//   node scripts/roster-changes.mjs --report pr.md   also write a Markdown report (the PR body)
//
// Liquipedia records every move as a {{Transfer Row}} on monthly pages ("Player Transfers/2026/
// November"); its team lineups are built from the same rows. A pro's current team is the team their
// latest row moves them to: none if that row ends without a team, or moves them into a staff role.
// About 200 pages, read 50 at a time, 2.5 s apart: well within Liquipedia's API rules.
//
// Pros are matched to rows by handle, and by country when two Liquipedia players share a handle; a
// pro still matched to more than one is left alone and reported. A team already on the list keeps
// its name, code and region; a new one takes Liquipedia's short name as its code (or one made from
// its name when that is taken; edit it in players.json and the next run keeps it) and the region
// most of its listed players come from. Pros in a partner team's lineup
// who are not on the list are reported, not added: an entry needs a PUUID.
// Roster data © Liquipedia contributors, CC BY-SA 3.0.
import { readFileSync, writeFileSync } from 'node:fs';
import { fold, canonicalize, serialize, validate, isPartner } from './lib.mjs';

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

const args = process.argv.slice(2);
const write = args.includes('--write');
const reportPath = args.includes('--report') ? args[args.indexOf('--report') + 1] : null;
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
      const person = (strip(a['link' + sfx]) || name).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
      const flag = strip(a['flag' + sfx]).toLowerCase() || null;
      const move = { person, flag, date, seq: seq++, to, role, page: title };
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
  for (const list of moves.values()) for (const m of list) if (canonical.has(m.person)) m.person = canonical.get(m.person);
}

const current = new Map(); // player -> { team: lpName|null, move } for matched pros
const ambiguous = [];
for (const p of players) {
  let list = moves.get(keyOf(p.handle)) || [];
  if (!list.length) continue;
  let people = new Set(list.map(m => m.person));
  // Several Liquipedia players share this handle: keep the one from the pro's country. Rows often
  // carry no flag, so the flag picks the person and all of that person's rows count.
  if (people.size > 1 && p.countryCode) {
    const flag = FLAG_OF[p.countryCode.toLowerCase()] || p.countryCode.toLowerCase();
    const theirs = new Set(list.filter(m => m.flag === flag).map(m => m.person));
    if (theirs.size === 1) { list = list.filter(m => theirs.has(m.person)); people = theirs; }
  }
  if (people.size > 1) { ambiguous.push({ handle: p.handle, people: [...people] }); continue; }
  const move = latest(list);
  current.set(p, { team: move.to && !isStaff(move.role) ? move.to : null, move });
}

// ---- team names, codes, regions ----
// Rows name teams by their template key ("drg", "jd gaming"). Liquipedia's own templates give each
// key's full name ({{TeamName}}) and short name ({{TeamShort}}, e.g. DRG): expanded for all keys in
// a few requests, 30 s apart like other rendering calls.
const teamMeta = new Map(); // fold(key) -> { name, short }
{
  const keys = [...new Set([...current.values()].map(c => c.team).filter(Boolean))];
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
const ourName = new Map(Object.entries(OUR_NAME).map(([lp, ours]) => [fold(lp), ours]));
const resolveName = key => { const lp = displayName(key); return ourName.get(fold(lp)) || known.get(fold(lp))?.name || known.get(fold(key))?.name || lp; };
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

// New teams: region = most common baseRegion among the listed pros moving there.
const membersOf = new Map();
const shortOf = new Map(); // our name -> Liquipedia short name
for (const [p, c] of current) if (c.team) {
  const name = resolveName(c.team);
  if (teamMeta.get(fold(c.team))?.short) shortOf.set(name, teamMeta.get(fold(c.team)).short);
  if (!membersOf.has(name)) membersOf.set(name, []);
  membersOf.get(name).push(p);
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

// ---- apply ----
const changes = [];
const next = players.map(p => {
  const c = current.get(p);
  if (!c) return p;
  const team = c.team ? resolveName(c.team) : null;
  if (team === p.team) return p;
  const info = team ? teamInfo.get(team) : null;
  const region = info ? (info.region ?? p.baseRegion) : p.baseRegion;
  changes.push({ handle: p.handle, from: p.team, to: team, code: info?.code ?? null, isNew: !!team && !known.has(fold(team)), move: c.move });
  return { ...p, team, teamCode: info ? info.code : null, region };
});

// Partner lineups' players who are not on the list (other teams' would run into the thousands).
const listed = new Set(players.map(p => keyOf(p.handle)));
const partnerNames = new Set(players.filter(isPartner).map(p => fold(p.team)));
const unlisted = new Map(); // person -> { team, move }
const latestByPerson = new Map();
for (const list of moves.values()) for (const m of list) {
  const cur = latestByPerson.get(m.person);
  if (!cur || m.date > cur.date || (m.date === cur.date && m.seq < cur.seq)) latestByPerson.set(m.person, m);
}
for (const [person, m] of latestByPerson) {
  if (!m.to || isStaff(m.role) || listed.has(keyOf(person))) continue;
  const team = resolveName(m.to);
  if (partnerNames.has(fold(team))) unlisted.set(person, { team, move: m });
}

const problems = validate(next);
if (problems.length) throw new Error(`The changes would make players.json invalid:\n${problems.slice(0, 20).join('\n')}`);
if (write && changes.length) writeFileSync(path, serialize(canonicalize(next)), 'utf8');

// ---- report ----
const lp = (page, label = page) => `[${label}](https://liquipedia.net/valorant/${encodeURIComponent(page.replace(/ /g, '_')).replace(/%2F/g, '/')})`;
const teamText = name => name ?? '*no team*';
const lines = [`Checked ${players.length} pros against ${rows.toLocaleString('en')} transfers on Liquipedia; ${current.size} have a transfer on record.`, ''];
if (changes.length) {
  lines.push(`### ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}`, '', '| Pro | From | To | Since | Source |', '| --- | --- | --- | --- | --- |');
  for (const c of changes.sort((a, b) => a.handle.localeCompare(b.handle, 'en'))) {
    const to = c.to ? `${c.to} (${c.code}${c.isNew ? ', new' : ''})` : teamText(null);
    const role = c.move.role ? ` as ${c.move.role}` : '';
    lines.push(`| ${c.handle} | ${teamText(c.from)} | ${to}${role} | ${c.move.date.replace(/-00/g, '')} | ${lp(c.move.page, c.move.page.replace('Player Transfers/', ''))} |`);
  }
  const fresh = [...teamInfo].filter(([name]) => !known.has(fold(name)));
  if (fresh.length) lines.push('', `New teams take Liquipedia's short name as their code (${fresh.map(([n, t]) => `${n}: ${t.code}`).join(', ')}). Change one in players.json if it is wrong; the next run keeps it.`);
} else lines.push('No roster changes.');
if (ambiguous.length) {
  lines.push('', `### Not changed: more than one Liquipedia player with this handle (${ambiguous.length})`, '');
  for (const a of ambiguous) lines.push(`- ${a.handle}: ${a.people.map(x => lp(x)).join(', ')}`);
}
if (unlisted.size) {
  lines.push('', `### On a partner team but not on the list (${unlisted.size})`, '', 'Their accounts need adding first ([add a player](https://github.com/araise3/prodex/issues/new?template=add-player.yml)); the next run gives them their team.', '');
  for (const [person, u] of [...unlisted].sort((a, b) => a[1].team.localeCompare(b[1].team, 'en') || a[0].localeCompare(b[0], 'en'))) lines.push(`- ${lp(person)} (${u.team}${u.move.role ? `, ${u.move.role}` : ''})`);
}
lines.push('', '<sub>Roster data from [Liquipedia](https://liquipedia.net/valorant/), CC BY-SA 3.0. Made by `scripts/roster-changes.mjs`.</sub>');
const report = lines.join('\n') + '\n';
if (reportPath) writeFileSync(reportPath, report, 'utf8');
console.log(report);
if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `changes=${changes.length}\n`, { flag: 'a' });
