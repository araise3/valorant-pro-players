// Checks players.json. With --fix, also rewrites it in canonical order and format.
//
//   node scripts/check.mjs          (what CI runs)
//   node scripts/check.mjs --fix    (sort players and format the file)

import { readFile, writeFile } from 'node:fs/promises';
import { canonicalize, serialize, validate } from './lib.mjs';

const path = new URL('../players.json', import.meta.url);
const fix = process.argv.includes('--fix');
const text = await readFile(path, 'utf8');

let players;
try {
  players = JSON.parse(text);
} catch (error) {
  console.error(`players.json is not valid JSON: ${error.message}`);
  process.exit(1);
}

const errors = validate(players);
if (errors.length) {
  console.error(`players.json has ${errors.length} problem${errors.length === 1 ? '' : 's'}:`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const canonical = serialize(canonicalize(players));
if (canonical !== text.replace(/\r\n/g, '\n')) {
  if (fix) {
    await writeFile(path, canonical, 'utf8');
    console.log('Sorted and formatted players.json.');
  } else {
    console.error('players.json is valid but not sorted or formatted. Run: node scripts/check.mjs --fix');
    process.exit(1);
  }
}

const accounts = players.reduce((total, player) => total + player.accounts.length, 0);
console.log(`players.json is valid: ${players.length} players, ${accounts} accounts.`);
