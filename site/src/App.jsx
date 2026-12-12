import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRightIcon, GlobeIcon, ListIcon, SearchIcon, SearchXIcon, UsersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Toaster } from "@/components/ui/sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CountryPicker } from "@/components/CountryPicker";
import { Pager } from "@/components/Pager";
import { PlayersTable, firstSortDir, sortPlayers } from "@/components/PlayersTable";
import { TeamsView } from "@/components/TeamsView";
import { REGIONS, countriesOf, filterPlayers, prepare, teamsOf } from "@/lib/players";

const PAGE_SIZE = 50;
const REPO = "https://github.com/araise3/valorant-pro-players";
const SUGGEST = `${REPO}/issues/new/choose`;

function initialParams() {
  const p = new URLSearchParams(location.search);
  const region = p.get("region");
  return {
    query: p.get("q") || "",
    region: REGIONS.includes(region) ? region : "",
    country: /^[A-Z]{2}$/.test(p.get("country") || "") ? p.get("country") : "",
    view: p.get("view") === "teams" ? "teams" : "players",
  };
}

function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 pt-[env(safe-area-inset-top)] backdrop-blur supports-backdrop-filter:bg-background/60">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-3 sm:px-6">
        <a href="/" className="flex items-center gap-2 font-heading font-semibold">
          <img src="/favicon.svg" alt="" className="size-6" />
          Pro Trackers
        </a>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="sm" asChild>
            <a href={REPO}>
              GitHub
              <ArrowUpRightIcon className="text-muted-foreground" />
            </a>
          </Button>
          <Button size="sm" asChild>
            <a href={SUGGEST}>Suggest a pro</a>
          </Button>
        </div>
      </div>
    </header>
  );
}

// Same height as the table: a 40px header row, then 48px rows.
function LoadingRows() {
  return (
    <div>
      <div className="h-10 border-b" />
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="flex h-12 items-center gap-4 border-b px-3 last:border-b-0 sm:px-4">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-4 w-32 max-sm:hidden" />
          <Skeleton className="h-4 w-36" />
          <Skeleton className="ml-auto h-7 w-14 sm:w-32" />
        </div>
      ))}
    </div>
  );
}

function NoResults({ term }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon"><SearchXIcon /></EmptyMedia>
        <EmptyTitle>{term ? `No pro matching “${term}”` : "No pros in this filter"}</EmptyTitle>
        <EmptyDescription>They may not be in the list yet. Know their account? Add it on GitHub.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" size="sm" asChild>
          <a href={SUGGEST}>Suggest a pro</a>
        </Button>
      </EmptyContent>
    </Empty>
  );
}

export default function App() {
  const init = useMemo(initialParams, []);
  const [data, setData] = useState(null); // { players, version }
  const [error, setError] = useState(false);
  const [view, setView] = useState(init.view);
  const [query, setQuery] = useState(init.query);
  const [region, setRegion] = useState(init.region);
  const [country, setCountry] = useState(init.country);
  const [partnersOnly, setPartnersOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState(null); // null = best match / partner players first; else { key, dir }
  const search = useRef(null);
  const listTop = useRef(null);

  useEffect(() => {
    fetch("/api/players")
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((body) => setData({ players: prepare(body.players), version: body.version }))
      .catch(() => setError(true));
  }, []);

  // Focus the search on load with a mouse and keyboard only: on a phone it would open the keyboard over the page.
  useEffect(() => {
    if (matchMedia("(hover: hover) and (pointer: fine)").matches) search.current?.focus();
  }, []);

  // "/" focuses the search
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "/" || e.target.closest?.("input, textarea, [contenteditable]")) return;
      e.preventDefault();
      search.current?.focus();
      search.current?.select();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // keep filters shareable in the URL; any filter change goes back to page 1
  useEffect(() => {
    const u = new URL(location.href);
    const set = (k, v) => (v ? u.searchParams.set(k, v) : u.searchParams.delete(k));
    set("q", query.trim());
    set("region", region);
    set("country", country);
    set("view", view === "teams" ? "teams" : "");
    history.replaceState(null, "", u);
    setPage(1);
  }, [query, region, country, partnersOnly, view, sort]);

  const players = data?.players || [];
  const filters = { query, region, country, partnersOnly };
  const results = useMemo(() => sortPlayers(filterPlayers(players, filters), sort), [players, query, region, country, partnersOnly, sort]); // eslint-disable-line react-hooks/exhaustive-deps
  // header click: first direction (ascending; descending for numbers), then the other, then the default order
  const onSort = (key) =>
    setSort((s) => {
      const first = firstSortDir(key);
      if (s?.key !== key) return { key, dir: first };
      return s.dir === first ? { key, dir: first === "asc" ? "desc" : "asc" } : null;
    });
  const teams = useMemo(() => teamsOf(players, filters), [players, query, region, country]); // eslint-disable-line react-hooks/exhaustive-deps
  const countries = useMemo(() => countriesOf(players), [players]);
  const stats = useMemo(
    () => ({
      accounts: players.reduce((n, p) => n + (p.accounts?.length || 0), 0),
      teams: new Set(players.map((p) => p.teamCode).filter(Boolean)).size,
    }),
    [players],
  );

  const term = query.trim();
  const pageCount = Math.max(1, Math.ceil(results.length / PAGE_SIZE));
  const pageRows = results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  // New page: jump (no smooth scroll, paging is frequent) back to the top of the list if it's scrolled out of view.
  const changePage = (n) => {
    setPage(n);
    if (listTop.current && listTop.current.getBoundingClientRect().top < 0) listTop.current.scrollIntoView({ block: "start" });
  };

  return (
    <TooltipProvider>
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-3 pt-10 pb-[calc(4rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-14">
        <section className="mb-8">
          <h1 className="font-heading text-3xl font-semibold tracking-tight text-balance sm:text-4xl">Find any pro's real tracker.gg</h1>
          <p className="mt-3 max-w-[60ch] text-muted-foreground text-pretty">
            Fans often play under their favorite pro's name. Every account here is matched to the player, so the link takes you to
            the real one.
          </p>
          {data ? (
            <dl className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {[
                [players.length, "pros"],
                [stats.accounts, "accounts"],
                [stats.teams, "partner teams"],
              ].map(([n, label]) => (
                <div key={label} className="flex items-baseline gap-1.5">
                  <dt className="sr-only">{label}</dt>
                  <dd className="font-semibold tabular-nums">{n}</dd>
                  <span className="text-muted-foreground" aria-hidden="true">{label}</span>
                </div>
              ))}
            </dl>
          ) : (
            <Skeleton className="mt-5 h-5 w-72" />
          )}
        </section>

        <Tabs value={view} onValueChange={setView} className="gap-4">
          <div ref={listTop} className="flex scroll-mt-20 flex-col gap-3">
            <InputGroup className="h-11 bg-card">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                ref={search}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
                placeholder={view === "teams" ? "Search a team or pro" : "Search a pro or team"}
                aria-label="Search pros or teams"
                autoComplete="off"
                spellCheck={false}
                className="text-base"
              />
              <InputGroupAddon align="inline-end">
                {query ? (
                  <InputGroupButton size="xs" onClick={() => { setQuery(""); search.current?.focus(); }}>Clear</InputGroupButton>
                ) : (
                  <Kbd className="max-sm:hidden">/</Kbd>
                )}
              </InputGroupAddon>
            </InputGroup>

            <div className="flex flex-wrap items-center gap-2">
              <TabsList>
                <TabsTrigger value="players"><ListIcon />Players</TabsTrigger>
                <TabsTrigger value="teams"><UsersIcon />Teams</TabsTrigger>
              </TabsList>
              <Separator orientation="vertical" className="mx-1 h-5! max-sm:hidden" />
              <Select value={region || "all"} onValueChange={(v) => setRegion(v === "all" ? "" : v)}>
                <SelectTrigger className="w-[calc(50%-0.25rem)] text-left sm:w-40 *:data-[slot=select-value]:flex-1" aria-label="Region">
                  <GlobeIcon className="text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper" align="start">
                  <SelectGroup>
                    <SelectItem value="all">All regions</SelectItem>
                    {REGIONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                  </SelectGroup>
                </SelectContent>
              </Select>
              <div className="w-[calc(50%-0.25rem)] sm:w-auto">
                <CountryPicker countries={countries} value={country} onChange={setCountry} />
              </div>
              {view === "players" && (
                <div className="flex items-center gap-2 sm:ml-auto">
                  <Switch id="partners" checked={partnersOnly} onCheckedChange={setPartnersOnly} />
                  <Label htmlFor="partners" className="font-normal text-muted-foreground">Partner teams only</Label>
                </div>
              )}
            </div>
          </div>

          <TabsContent value="players">
            <Card className="gap-0 py-0">
              <CardHeader className="flex items-center justify-between border-b py-3 [.border-b]:pb-3">
                <CardDescription aria-live="polite">
                  {!data ? "Loading players…" : results.length === 0 ? "No matches" : `${results.length} ${results.length === 1 ? "pro" : "pros"}${term ? ` matching “${term}”` : ""}`}
                </CardDescription>
                {pageCount > 1 && <CardDescription className="tabular-nums">Page {page} of {pageCount}</CardDescription>}
              </CardHeader>
              <CardContent className="px-0">
                {error ? (
                  <Empty>
                    <EmptyHeader>
                      <EmptyTitle>Couldn't load the player list</EmptyTitle>
                      <EmptyDescription>Reload the page to try again.</EmptyDescription>
                    </EmptyHeader>
                  </Empty>
                ) : !data ? (
                  <LoadingRows />
                ) : results.length === 0 ? (
                  <NoResults term={term} />
                ) : (
                  <PlayersTable players={pageRows} sort={sort} onSort={onSort} />
                )}
              </CardContent>
              {pageCount > 1 && (
                <CardFooter className="justify-center border-t py-3 [.border-t]:pt-3">
                  <Pager page={page} total={pageCount} onChange={changePage} />
                </CardFooter>
              )}
            </Card>
          </TabsContent>

          <TabsContent value="teams">
            {!data ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-64 rounded-xl" />)}
              </div>
            ) : teams.length === 0 ? (
              <Card><NoResults term={term} /></Card>
            ) : (
              <TeamsView teams={teams} query={query} />
            )}
          </TabsContent>
        </Tabs>

        <Separator className="mt-14 mb-6" />
        <footer className="grid max-w-[65ch] gap-1.5 text-sm text-muted-foreground text-pretty">
          <p>Some profiles are private on tracker.gg until the player makes them public there. Riot IDs change, so links follow each account to its current one, checked every few hours.</p>
          <p>
            Data: <a className="text-foreground underline" href={REPO}>valorant-pro-players</a> (CC BY 4.0). Not affiliated with Riot
            Games or Tracker Network.
          </p>
        </footer>
      </main>
      <Toaster theme="dark" position="bottom-center" />
    </TooltipProvider>
  );
}
