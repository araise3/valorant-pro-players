# VALORANT pro players

A community-maintained list of VALORANT pro players and the PUUIDs of their
accounts: 416 players and 422 accounts at the first release. Each player has a team when
they are on a VCT partnered roster, a VCT region and a country.

It started as the pro search index of [vlravg](https://github.com/araise3/vlravg).

## Download

Every change gets a dated release. These links always point to the newest one:

- JSON: https://github.com/araise3/valorant-pro-players/releases/latest/download/pro-players.json
- CSV: https://github.com/araise3/valorant-pro-players/releases/latest/download/pro-players.csv

Older versions and a list of what changed in each are on the
[releases page](https://github.com/araise3/valorant-pro-players/releases).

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
| --- | --- |
| `handle` | The player's pro name. Unique, ignoring case and accents. |
| `team`, `teamCode` | Their VCT partnered team, or both `null`. Players on other teams have no team here. |
| `region` | The team's VCT region (`Americas`, `EMEA`, `Pacific`, `China`), or `baseRegion` when they have no team. |
| `baseRegion` | The region they played in during 2026. `null` when unknown. |
| `countryCode` | Two-letter ISO 3166 code (either case), or `null`. |
| `accounts` | One or more `{ "puuid": ... }`. The first is the main account. |

Accounts are PUUIDs only. Riot IDs (`Name#TAG`) change, so they are not stored;
look up the current Riot ID from the PUUID when you need it.

The release `pro-players.json` wraps the same array with `version`,
`playerCount`, `accountCount` and `partnerPlayerCount`. The CSV has one row per
account; `account_index` 0 is the main account.

## How accurate is it?

Most accounts were matched to players through public sources: ranked
leaderboards, team tags in Riot IDs, linked socials, and which known pros an
account plays with most. That is strong evidence, but the players and teams have
not confirmed it. Treat an entry as "very likely this player", not as proven.

If an account is yours and you want it removed, [open a removal
request](../../issues/new?template=remove-account.yml). It will be removed, no
questions asked.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: open an issue with the
form, or edit `players.json` in a pull request.

## License

The data is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/);
the scripts are under the MIT license. See [LICENSE](LICENSE).
VALORANT is a trademark of Riot Games. This project is not affiliated with Riot Games.
