// Prints a Markdown summary of what changed between two player lists.
// Either file may be a players.json array or a built pro-players.json index.
//
//   node scripts/diff.mjs <before.json> <after.json>

import { readFile } from 'node:fs/promises';
import { canonicalize, diffMarkdown } from './lib.mjs';

const load = async path => {
  const data = JSON.parse(await readFile(path, 'utf8'));
  return canonicalize(Array.isArray(data) ? data : data.players);
};
const [beforePath, afterPath] = process.argv.slice(2);
if (!beforePath || !afterPath) {
  console.error('Usage: node scripts/diff.mjs <before.json> <after.json>');
  process.exit(2);
}
console.log(diffMarkdown(await load(beforePath), await load(afterPath)));
