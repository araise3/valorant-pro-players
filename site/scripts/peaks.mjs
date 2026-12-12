// Writes src/lib/peaks.json, the per-account peak ranks the site shows in its Peak RR column,
// from the repository's pro-players-with-peaks.json (made by resolve-peaks.mjs). Keyed by puuid,
// so it keeps working when a player is renamed or the list gains players without a peak yet.
//
//   node scripts/peaks.mjs [path/to/pro-players-with-peaks.json]

import { readFile, writeFile } from "node:fs/promises";

const src = process.argv[2] || new URL("../../pro-players-with-peaks.json", import.meta.url);
const { generatedAt, players } = JSON.parse(await readFile(src, "utf8"));

const accounts = {};
for (const p of players)
  for (const a of p.accounts || [])
    if (a.puuid && a.peak?.tier) {
      const { tier, name, rr, act } = a.peak;
      accounts[a.puuid.toLowerCase()] = { tier, name, rr, act };
    }

await writeFile(new URL("../src/lib/peaks.json", import.meta.url), JSON.stringify({ generatedAt, accounts }, null, 1) + "\n", "utf8");
console.log(`Wrote src/lib/peaks.json: ${Object.keys(accounts).length} accounts with a peak.`);
