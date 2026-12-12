import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildIndex, canonicalize, diffMarkdown, serialize, toCsv, validate } from '../scripts/lib.mjs';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const player = (handle, puuids, extra = {}) => ({
  handle, team: null, teamCode: null, region: 'EMEA', baseRegion: 'EMEA', countryCode: 'DE',
  accounts: puuids.map(puuid => ({ puuid })), ...extra,
});

test('the committed players.json is valid and canonical', async () => {
  const text = await readFile(new URL('../players.json', import.meta.url), 'utf8');
  const players = JSON.parse(text);
  assert.deepEqual(validate(players), []);
  assert.equal(serialize(canonicalize(players)), text.replace(/\r\n/g, '\n'));
});

test('a valid list has no problems', () => {
  assert.deepEqual(validate([
    player('alpha', [A, B]),
    player('beta', [C], { team: 'Team Liquid', teamCode: 'TL', region: 'EMEA', baseRegion: 'Americas' }),
  ]), []);
});

test('duplicate PUUIDs and handles are rejected, whatever their case', () => {
  const errors = validate([player('Alpha', [A]), player('alpha', [B]), player('gamma', [A.toUpperCase()])]);
  assert.ok(errors.some(error => error.includes('handle is already used')));
  assert.ok(errors.some(error => error.includes(`PUUID ${A} is already listed`)));
});

test('malformed fields are rejected with a reason', () => {
  const cases = [
    [player('x', ['not-a-puuid']), 'is not a PUUID'],
    [player('x', []), 'at least one account'],
    [player('x', [A], { riotId: 'x#1' }), 'unknown field "riotId"'],
    [{ ...player('x', [A]), accounts: [{ puuid: A, riotId: 'x#1' }] }, 'Accounts only hold "puuid"'],
    [player('x', [A], { region: 'Europe' }), '"region" must be one of'],
    [player('x', [A], { team: 'Liquid' }), 'both be set or both be null'],
    [player('x', [A], { region: 'Pacific' }), 'without a team must have "region" equal'],
    [player('x', [A], { countryCode: 'DEU' }), 'two-letter'],
    [player(' x', [A]), 'leading or trailing spaces'],
  ];
  for (const [entry, message] of cases) {
    const errors = validate([entry]);
    assert.ok(errors.some(error => error.includes(message)), `${message}: ${errors.join(' | ')}`);
  }
  const { countryCode, ...noCountry } = player('x', [A]);
  assert.ok(validate([noCountry]).some(error => error.includes('missing field "countryCode"')));
});

test('one team code always names the same team and region', () => {
  const errors = validate([
    player('a', [A], { team: 'Team Liquid', teamCode: 'TL' }),
    player('b', [B], { team: 'Team Liquid', teamCode: 'TL', region: 'Americas' }),
  ]);
  assert.ok(errors.some(error => error.includes('team TL is')));
});

test('canonical form sorts players but keeps account order', () => {
  const sorted = canonicalize([player('beta', [C]), player('Alpha', [B.toUpperCase(), A])]);
  assert.deepEqual(sorted.map(entry => entry.handle), ['Alpha', 'beta']);
  assert.deepEqual(sorted[0].accounts, [{ puuid: B }, { puuid: A }]);
});

test('the index and CSV carry every account', () => {
  const players = [player('alpha', [A, B], { team: 'Team, "Q"', teamCode: 'Q', countryCode: 'de' })];
  const index = buildIndex(players, { version: 'v2026.12.05' });
  assert.equal(index.version, 'v2026.12.05');
  assert.equal(index.accountCount, 2);
  assert.equal(index.partnerPlayerCount, 0); // Q is not a partner team
  assert.equal(index.players[0].partner, false);
  const csv = toCsv(players).trim().split('\n');
  assert.equal(csv.length, 3);
  assert.equal(csv[1], `alpha,0,${A},"Team, ""Q""",Q,EMEA,EMEA,DE,false`);
  assert.equal(csv[2].split(',')[1], '1');
});

test('partner teams are marked by code, other teams are not', () => {
  const index = buildIndex([player('alpha', [A], { team: 'Fnatic', teamCode: 'FNC' }), player('beta', [B], { team: 'Team Q', teamCode: 'Q' }), player('gamma', [C])]);
  assert.deepEqual(index.players.map(entry => entry.partner), [true, false, false]);
  assert.equal(index.partnerPlayerCount, 1);
});

test('the release diff names added, removed, changed and moved entries', () => {
  const before = [player('alpha', [A]), player('beta', [B]), player('gone', [C])];
  const after = [player('alpha', [A, C], { countryCode: 'FR' }), player('Beta', [B], { team: 'Fnatic', teamCode: 'FNC' }), player('new', ['44444444-4444-4444-8444-444444444444'])];
  const notes = diffMarkdown(before, after);
  assert.match(notes, /### Added \(1\)\n\n- new \(EMEA\)/);
  assert.match(notes, /### Removed \(1\)\n\n- gone/);
  assert.match(notes, /- alpha: country DE → FR; 1 account added/);
  assert.match(notes, /- Beta: renamed from beta; team none → FNC/);
  assert.match(notes, /gone → alpha/);
  assert.equal(diffMarkdown(before, before), 'No player changes.');
});
