// Shared helpers for checking, formatting and building the pro player list.
// No dependencies: Node 20 or newer is enough.

export const PUUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const REGIONS = ['Americas', 'EMEA', 'Pacific', 'China'];
export const PLAYER_KEYS = ['handle', 'team', 'teamCode', 'region', 'baseRegion', 'countryCode', 'accounts'];
const TEAM_CODE_RE = /^[A-Za-z0-9]{1,6}$/;

// The VCT partner teams, by teamCode. `team` holds every pro's current team, partner or not; this
// list is what marks the partners (the release files carry it as "partner" on each player, and the
// site's partner filter and Teams view use it). Add a code here when a partner team joins the list.
export const PARTNER_TEAMS = new Set([
  '100T', 'AG', 'BBL', 'BLG', 'CR', 'EDG', 'FNC', 'FS', 'FUT', 'G2', 'GAM', 'GEN', 'JDG', 'KC', 'KRU', 'LEV', 'LOUD',
  'M8', 'MIBR', 'NRG', 'PRX', 'RRQ', 'SEN', 'T1', 'TE', 'TH', 'TL', 'TYL', 'VIT', 'WBG', 'XLG', 'ZETA',
]);
export const isPartner = player => PARTNER_TEAMS.has(String(player?.teamCode ?? '').toUpperCase());
const COUNTRY_RE = /^[A-Za-z]{2}$/;

// Case- and accent-insensitive key, the same fold vlravg uses for search.
export const fold = value => String(value ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('en');

export const compareHandles = (a, b) => a.handle.localeCompare(b.handle, 'en', { sensitivity: 'base' });

// Canonical file layout: players sorted by handle, keys in PLAYER_KEYS order,
// PUUIDs lower-case, two-space JSON with a trailing newline. Account order is
// kept: the first account is the player's main.
export function canonicalize(players) {
  return [...players]
    .map(player => {
      const out = {};
      for (const key of PLAYER_KEYS) out[key] = player[key];
      out.accounts = (player.accounts || []).map(account => ({ puuid: String(account.puuid ?? '').toLowerCase() }));
      return out;
    })
    .sort(compareHandles);
}

export const serialize = players => `${JSON.stringify(players, null, 2)}\n`;

// Returns a list of human-readable problems; empty means the list is valid.
export function validate(players) {
  const errors = [];
  if (!Array.isArray(players)) return ['players.json must be a JSON array of players.'];

  const handles = new Map();
  const puuids = new Map();
  const teams = new Map();

  players.forEach((player, index) => {
    const where = `Player ${index + 1}${typeof player?.handle === 'string' ? ` (${player.handle})` : ''}`;
    if (!player || typeof player !== 'object' || Array.isArray(player)) {
      errors.push(`${where}: must be an object.`);
      return;
    }
    for (const key of Object.keys(player)) {
      if (!PLAYER_KEYS.includes(key)) errors.push(`${where}: unknown field "${key}". Allowed: ${PLAYER_KEYS.join(', ')}.`);
    }
    for (const key of PLAYER_KEYS) {
      if (!(key in player)) errors.push(`${where}: missing field "${key}" (use null when unknown).`);
    }

    const { handle, team, teamCode, region, baseRegion, countryCode, accounts } = player;
    if (typeof handle !== 'string' || !handle.trim()) {
      errors.push(`${where}: "handle" must be a non-empty string.`);
    } else {
      if (handle !== handle.trim()) errors.push(`${where}: "handle" has leading or trailing spaces.`);
      const key = fold(handle);
      if (handles.has(key)) errors.push(`${where}: handle is already used by ${handles.get(key)}. Add the account to that player instead.`);
      else handles.set(key, where);
    }

    if ((team === null) !== (teamCode === null)) errors.push(`${where}: "team" and "teamCode" must both be set or both be null.`);
    if (team !== null && team !== undefined && (typeof team !== 'string' || !team.trim())) errors.push(`${where}: "team" must be a non-empty string or null.`);
    if (teamCode !== null && teamCode !== undefined && !TEAM_CODE_RE.test(String(teamCode))) {
      errors.push(`${where}: "teamCode" must be 1–6 letters or digits, or null.`);
    }
    for (const [key, value] of [['region', region], ['baseRegion', baseRegion]]) {
      if (value !== null && value !== undefined && !REGIONS.includes(value)) {
        errors.push(`${where}: "${key}" must be one of ${REGIONS.join(', ')} or null.`);
      }
    }
    if (teamCode === null && region !== baseRegion) {
      errors.push(`${where}: a player without a team must have "region" equal to "baseRegion".`);
    }
    if (typeof teamCode === 'string') {
      const seen = teams.get(teamCode);
      if (!seen) teams.set(teamCode, { team, region, where });
      else if (seen.team !== team || seen.region !== region) {
        errors.push(`${where}: team ${teamCode} is "${team}" (${region}) here but "${seen.team}" (${seen.region}) for ${seen.where}.`);
      }
    }
    if (countryCode !== null && countryCode !== undefined && !COUNTRY_RE.test(String(countryCode))) {
      errors.push(`${where}: "countryCode" must be a two-letter ISO 3166 code or null.`);
    }

    if (!Array.isArray(accounts) || accounts.length === 0) {
      errors.push(`${where}: "accounts" must list at least one account.`);
      return;
    }
    accounts.forEach((account, accountIndex) => {
      const accountWhere = `${where}, account ${accountIndex + 1}`;
      if (!account || typeof account !== 'object' || Array.isArray(account)) {
        errors.push(`${accountWhere}: must be an object like {"puuid": "..."}.`);
        return;
      }
      for (const key of Object.keys(account)) {
        if (key !== 'puuid') errors.push(`${accountWhere}: unknown field "${key}". Accounts only hold "puuid" (no Riot IDs: they change).`);
      }
      const puuid = String(account.puuid ?? '').toLowerCase();
      if (!PUUID_RE.test(puuid)) {
        errors.push(`${accountWhere}: "${account.puuid}" is not a PUUID (8-4-4-4-12 hex digits).`);
        return;
      }
      if (puuids.has(puuid)) errors.push(`${accountWhere}: PUUID ${puuid} is already listed for ${puuids.get(puuid)}.`);
      else puuids.set(puuid, where);
    });
  });

  return errors;
}

// The published index: the players.json entries, each with "partner" added (true when their team
// is a VCT partner team), so consumers need not keep their own list of partners.
export function buildIndex(players, { version = null } = {}) {
  const accountCount = players.reduce((total, player) => total + player.accounts.length, 0);
  const withPartner = players.map(player => ({ ...player, partner: isPartner(player) }));
  return {
    version,
    playerCount: players.length,
    accountCount,
    partnerPlayerCount: withPartner.filter(player => player.partner).length,
    players: withPartner,
  };
}

const csvCell = value => {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

// One row per account. account_index 0 is the main account.
export function toCsv(players) {
  const header = ['handle', 'account_index', 'puuid', 'team', 'team_code', 'region', 'base_region', 'country_code', 'partner'];
  const rows = players.flatMap(player => player.accounts.map((account, index) => [
    player.handle, index, account.puuid, player.team, player.teamCode, player.region, player.baseRegion,
    player.countryCode ? player.countryCode.toUpperCase() : null, isPartner(player),
  ]));
  return `${[header, ...rows].map(row => row.map(csvCell).join(',')).join('\n')}\n`;
}

// What changed between two player lists, keyed by PUUID and handle.
export function diffPlayers(before, after) {
  const byHandle = list => new Map(list.map(player => [fold(player.handle), player]));
  const accountOwners = list => new Map(list.flatMap(player => player.accounts.map(account => [account.puuid, player.handle])));
  const oldPlayers = byHandle(before);
  const newPlayers = byHandle(after);
  const oldAccounts = accountOwners(before);
  const newAccounts = accountOwners(after);

  const describe = player => [player.team && `${player.team}`, player.region].filter(Boolean).join(', ');
  const added = after.filter(player => !oldPlayers.has(fold(player.handle)));
  const removed = before.filter(player => !newPlayers.has(fold(player.handle)));
  const changed = [];
  for (const player of after) {
    const old = oldPlayers.get(fold(player.handle));
    if (!old) continue;
    const notes = [];
    if (old.handle !== player.handle) notes.push(`renamed from ${old.handle}`);
    if (old.teamCode !== player.teamCode) notes.push(`team ${old.teamCode ?? 'none'} → ${player.teamCode ?? 'none'}`);
    if (old.region !== player.region) notes.push(`region ${old.region ?? 'none'} → ${player.region ?? 'none'}`);
    if (old.countryCode?.toUpperCase() !== player.countryCode?.toUpperCase()) {
      notes.push(`country ${old.countryCode?.toUpperCase() ?? 'none'} → ${player.countryCode?.toUpperCase() ?? 'none'}`);
    }
    const oldPuuids = old.accounts.map(account => account.puuid);
    const newPuuids = player.accounts.map(account => account.puuid);
    const gained = newPuuids.filter(puuid => !oldPuuids.includes(puuid)).length;
    const lost = oldPuuids.filter(puuid => !newPuuids.includes(puuid)).length;
    if (gained) notes.push(`${gained} account${gained === 1 ? '' : 's'} added`);
    if (lost) notes.push(`${lost} account${lost === 1 ? '' : 's'} removed`);
    if (!gained && !lost && oldPuuids.join() !== newPuuids.join()) notes.push('main account changed');
    if (notes.length) changed.push({ handle: player.handle, notes });
  }
  const moved = [...newAccounts].filter(([puuid, handle]) => oldAccounts.has(puuid) && fold(oldAccounts.get(puuid)) !== fold(handle) && oldPlayers.has(fold(handle)))
    .map(([puuid, handle]) => ({ puuid, from: oldAccounts.get(puuid), to: handle }));

  return { added, removed, changed, moved, describe };
}

export function diffMarkdown(before, after) {
  const { added, removed, changed, moved, describe } = diffPlayers(before, after);
  if (!added.length && !removed.length && !changed.length && !moved.length) return 'No player changes.';
  const lines = [];
  const section = (title, items) => {
    if (!items.length) return;
    lines.push(`### ${title} (${items.length})`, '', ...items, '');
  };
  section('Added', added.map(player => `- ${player.handle}${describe(player) ? ` (${describe(player)})` : ''}`));
  section('Removed', removed.map(player => `- ${player.handle}`));
  section('Changed', changed.map(({ handle, notes }) => `- ${handle}: ${notes.join('; ')}`));
  section('Accounts moved between players', moved.map(({ puuid, from, to }) => `- \`${puuid}\`: ${from} → ${to}`));
  return lines.join('\n').trimEnd();
}
