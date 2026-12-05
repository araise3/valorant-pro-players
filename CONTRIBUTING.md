# Contributing

There are two ways to help. Both are fine; pick whichever suits you.

## 1. Open an issue (no Git needed)

Use one of the issue forms:

- [Add a player or account](../../issues/new?template=add-player.yml)
- [Fix a player](../../issues/new?template=fix-player.yml) (team, region, country, name)
- [Remove an account](../../issues/new?template=remove-account.yml)

A maintainer checks it, makes the change and closes the issue.

## 2. Open a pull request

1. Edit [`players.json`](players.json). The fields are described in the
   [README](README.md#format). An account is a PUUID, never a Riot ID.
2. Run the check, which also sorts and formats the file:

   ```sh
   node scripts/check.mjs --fix
   npm test
   ```

   You need Node 20 or newer and nothing else. If you edit on github.com
   instead, the Check workflow runs the same check on your pull request.
3. In the pull request, say how you know a new account belongs to the player.

The Check workflow lists every added, removed and changed player in the run
summary, so reviewers see what the pull request does without reading the diff.

### Finding a PUUID

A PUUID never changes, unlike a Riot ID. To get one from a Riot ID, use any
service that resolves accounts, for example the
[HenrikDev API](https://docs.henrikdev.xyz)'s `/valorant/v1/account/{name}/{tag}`
endpoint (it needs a free key). If you cannot get it, open an issue with the
Riot ID instead.

### What counts as evidence

Good: the player or their team shows or names the account (stream, post, team
page), or the account plays mostly with the player's own teammates. Weak: a
matching name alone. Entries based only on a name are not accepted.

## Releases

Maintainers merge pull requests into `main`. Every merge that changes
`players.json` publishes a release named after the date (`v2026.12.05`, then
`v2026.12.05.2` for a second one that day), with `pro-players.json`,
`pro-players.csv` and a list of the changes. Nothing else needs doing.
