<div align="center">

<img src="site/public/favicon.svg" width="72" height="72" alt="">

# prodex

**The open index of VALORANT pro accounts.**<br>
Every known account of every listed pro, matched to the player by PUUID, so you always find the real one.

[![Pros](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fgithub.com%2Faraise3%2Fprodex%2Freleases%2Flatest%2Fdownload%2Fpro-players.json&query=%24.playerCount&label=pros&style=flat-square&labelColor=1b1b1f&color=c6f432)](https://github.com/araise3/prodex/releases/latest)
[![Accounts](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fgithub.com%2Faraise3%2Fprodex%2Freleases%2Flatest%2Fdownload%2Fpro-players.json&query=%24.accountCount&label=accounts&style=flat-square&labelColor=1b1b1f&color=c6f432)](https://github.com/araise3/prodex/releases/latest)
[![Latest release](https://img.shields.io/github/v/release/araise3/prodex?label=release&style=flat-square&labelColor=1b1b1f&color=3f3f46)](https://github.com/araise3/prodex/releases)
[![Check](https://img.shields.io/github/actions/workflow/status/araise3/prodex/check.yml?branch=main&label=check&style=flat-square&labelColor=1b1b1f)](https://github.com/araise3/prodex/actions/workflows/check.yml)
[![Data: CC BY 4.0](https://img.shields.io/badge/data-CC%20BY%204.0-3f3f46?style=flat-square&labelColor=1b1b1f)](LICENSE)

[**Open the site**](https://valorant-pro-trackers.araise197.workers.dev) &nbsp;·&nbsp;
[Download JSON](https://github.com/araise3/prodex/releases/latest/download/pro-players.json) &nbsp;·&nbsp;
[Download CSV](https://github.com/araise3/prodex/releases/latest/download/pro-players.csv) &nbsp;·&nbsp;
[Suggest a pro](https://github.com/araise3/prodex/issues/new?template=add-player.yml)

<br>

<a href="https://valorant-pro-trackers.araise197.workers.dev">
  <img src=".github/assets/site.png" width="860" alt="The prodex site: a searchable table of VALORANT pros with country, team, region, peak RR and a tracker.gg button for each">
</a>

</div>

<br>

## Why

Fans often play under their favorite pro's name, so searching a handle on tracker.gg rarely lands
on the real account. prodex keeps the accounts that actually belong to each pro, by PUUID: the one
account identifier that never changes, even when the player renames.

- **Every account**, not just the main: alts are listed in order, main first.
- **Team, region and country** for each pro, with VCT partner teams marked, kept current every week from Rostermania and Liquipedia.
- **Dated releases** in JSON and CSV, with a change list for each.
- **Checked on every change**: a CI check validates and formats the list, so the files stay clean.

## Quick start

The latest release always lives at the same URL.

```sh
curl -L https://github.com/araise3/prodex/releases/latest/download/pro-players.json -o pro-players.json
```

```js
const res = await fetch("https://github.com/araise3/prodex/releases/latest/download/pro-players.json");
const { version, players } = await res.json();

const aspas = players.find((p) => p.handle === "aspas");
console.log(version, aspas.team, aspas.accounts[0].puuid);
```

To turn a PUUID into the account's current Riot ID (`Name#TAG`), use any service that resolves
accounts, for example the [HenrikDev API](https://docs.henrikdev.xyz).

## Downloads

| File | What's in it |
| :--- | :--- |
| [`pro-players.json`](https://github.com/araise3/prodex/releases/latest/download/pro-players.json) | The full list, wrapped with `version`, `playerCount`, `accountCount` and `partnerPlayerCount`. Each player also has `partner`: `true` when their team is a VCT partner team. |
| [`pro-players.csv`](https://github.com/araise3/prodex/releases/latest/download/pro-players.csv) | One row per account. `account_index` 0 is the player's main; `partner` as in the JSON. |

Every change to the list publishes a release named after its date (`v2026.12.05`, then
`v2026.12.05.2` for a second one that day). Older versions and their change lists are on the
[releases page](https://github.com/araise3/prodex/releases).

## Format

[`players.json`](players.json) is the source: an array of players, sorted by handle.

```json
{
  "handle": "aspas",
  "team": "FUT Esports",
  "teamCode": "FUT",
  "region": "EMEA",
  "baseRegion": "EMEA",
  "countryCode": "BR",
  "accounts": [{ "puuid": "56e7a83e-b9c0-59c9-8485-0254134dbacf" }]
}
```

| Field | Meaning |
| :--- | :--- |
| `handle` | The player's pro name. Unique, ignoring case and accents. |
| `team`, `teamCode` | Their current team, or both `null` without one. The VCT partner teams are listed by code in [`scripts/lib.mjs`](scripts/lib.mjs) (`PARTNER_TEAMS`). |
| `region` | The team's VCT region (`Americas`, `EMEA`, `Pacific`, `China`), or `baseRegion` when they have no team. |
| `baseRegion` | The region they played in during 2026. `null` when unknown. |
| `countryCode` | Two-letter ISO 3166 code (either case), or `null`. |
| `accounts` | One or more `{ "puuid": ... }`. The first is the main account. |

> [!NOTE]
> Accounts are PUUIDs only. Riot IDs change with every rename, so they are never stored here:
> look up the current one from the PUUID when you need it.

## How accounts are matched

Most accounts were matched to players through public sources: ranked leaderboards, team tags in
Riot IDs, linked socials, and which known pros an account plays with most. A matching name alone
is never enough. The list started as the pro search index of
[vlravg](https://github.com/araise3/vlravg).

## The site

[The prodex site](https://valorant-pro-trackers.araise197.workers.dev) is built on this list:
search any pro, filter by region, country or partner team, sort by peak RR, and open the real
tracker.gg profile in one click. Anyone can suggest a missing pro right on the site, no GitHub
account needed: suggestions arrive here as issues. It lives in [`site/`](site), built with React, Vite and shadcn/ui,
and runs on a Cloudflare Worker that deploys on every push to `main`.

It always reads the newest release, so a merged change shows up within minutes without a redeploy.
Tracker links need Riot IDs, so the **Riot IDs** workflow looks up every account's current Riot ID
every 6 hours and stores it with the site's Worker, never in this repo. The site then links tracker.gg
directly.

## Rosters

Every Monday the **Rosters** workflow brings each pro's team up to date and opens one pull request,
"Roster changes", with every move and its source. A person looks it over and merges it.

- [Rostermania](https://vctrostermania.com) decides for every team it tracks (the partner teams and
  more), rumours included, as the list does.
- [Liquipedia](https://liquipedia.net/valorant/)'s transfers fill in everyone else, and never put a
  pro on, or take one off, a team Rostermania tracks. Its data is under
  [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- Pros on a partner roster who aren't on the list yet are named in the pull request, so their
  accounts can be added.
- Where several Liquipedia players share a handle, `LIQUIPEDIA_PAGES` in
  `scripts/roster-changes.mjs` pins the right page.

The workflow reads Rostermania's private repository with the `ROSTERMANIA_TOKEN` secret.

## Repository

```
players.json        the list, the single source of truth
scripts/            check, format and build the release files, resolve Riot IDs, compare rosters (Node 20+, no dependencies)
tests/              tests for the scripts
site/               the prodex site and its Worker
.github/            issue forms and the check, release, Riot IDs and Rosters workflows
```

## Contributing

Corrections and new accounts are welcome. Either way works:

- **Open an issue** with a form: [add a player or account](https://github.com/araise3/prodex/issues/new?template=add-player.yml),
  [fix a player](https://github.com/araise3/prodex/issues/new?template=fix-player.yml) or
  [remove an account](https://github.com/araise3/prodex/issues/new?template=remove-account.yml). No Git needed.
- **Open a pull request** that edits `players.json`, then run `npm run fix` and `npm test`.

Say how you know an account belongs to the player. [CONTRIBUTING.md](CONTRIBUTING.md) has the
details, including how to find a PUUID and what counts as evidence.

## License

The data is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and the scripts under
the MIT license; see [LICENSE](LICENSE).

<sub>VALORANT is a trademark of Riot Games. prodex is not affiliated with Riot Games or Tracker Network.</sub>
