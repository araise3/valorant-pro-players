// Builds the release files into dist/:
//   pro-players.json  the full list with counts (same shape vlravg serves)
//   pro-players.csv   one row per account
//
//   node scripts/build.mjs [version]

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { buildIndex, canonicalize, serialize, toCsv, validate } from './lib.mjs';

const players = JSON.parse(await readFile(new URL('../players.json', import.meta.url), 'utf8'));
const errors = validate(players);
if (errors.length) {
  console.error('players.json is invalid; run node scripts/check.mjs for details.');
  process.exit(1);
}
const sorted = canonicalize(players);
const version = process.argv[2] || null;
const dist = new URL('../dist/', import.meta.url);
await mkdir(dist, { recursive: true });
await writeFile(new URL('pro-players.json', dist), serialize(buildIndex(sorted, { version })), 'utf8');
await writeFile(new URL('pro-players.csv', dist), toCsv(sorted), 'utf8');
console.log(`Built dist/ for ${version || 'an unversioned build'}: ${sorted.length} players.`);
