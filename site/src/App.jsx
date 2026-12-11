import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { SearchIcon, SearchXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { ItemGroup, ItemSeparator } from "@/components/ui/item";
import { Kbd } from "@/components/ui/kbd";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Toaster } from "@/components/ui/sonner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TooltipProvider } from "@/components/ui/tooltip";
import { PlayerRow } from "@/components/PlayerRow";
import { REGIONS, filterPlayers, prepare } from "@/lib/players";

const PAGE = 60;
const REPO = "https://github.com/araise3/valorant-pro-players";

function initialParams() {
  const p = new URLSearchParams(location.search);
  const region = p.get("region");
  return { query: p.get("q") || "", region: REGIONS.includes(region) ? region : "" };
}

export default function App() {
  const [players, setPlayers] = useState(null);
  const [version, setVersion] = useState(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState(() => initialParams().query);
  const [region, setRegion] = useState(() => initialParams().region);
  const [partnersOnly, setPartnersOnly] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const search = useRef(null);

  useEffect(() => {
    fetch("/api/players")
      .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then((body) => { setPlayers(prepare(body.players)); setVersion(body.version); })
      .catch(() => setError(true));
  }, []);

  // "/" focuses the search, Escape clears it
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "/" && document.activeElement !== search.current) { e.preventDefault(); search.current?.focus(); search.current?.select(); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // keep the search shareable as ?q=&region=
  useEffect(() => {
    const u = new URL(location.href);
    query.trim() ? u.searchParams.set("q", query.trim()) : u.searchParams.delete("q");
    region ? u.searchParams.set("region", region) : u.searchParams.delete("region");
    history.replaceState(null, "", u);
    setShown(PAGE);
  }, [query, region, partnersOnly]);

  const results = useMemo(() => (players ? filterPlayers(players, { query, region, partnersOnly }) : []), [players, query, region, partnersOnly]);
  const term = query.trim();

  return (
    <TooltipProvider>
      <main className="mx-auto max-w-3xl px-4 pt-12 pb-16 sm:px-6 sm:pt-16">
        <header className="mb-8">
          <h1 className="font-heading text-3xl font-semibold tracking-tight sm:text-4xl">Pro Trackers</h1>
          <p className="mt-2 max-w-prose text-muted-foreground">
            The real tracker.gg profiles of {players ? players.length : "VALORANT"} pros. Every account is matched to the player, so you
            won't end up on a fan who borrowed their name.
          </p>
        </header>

        <div className="flex flex-col gap-3">
          <InputGroup className="h-11">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              ref={search}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }}
              placeholder="Search a pro or team"
              aria-label="Search pros or teams"
              autoComplete="off"
              spellCheck={false}
              autoFocus
              className="text-base"
            />
            {!query && (
              <InputGroupAddon align="inline-end">
                <Kbd>/</Kbd>
              </InputGroupAddon>
            )}
          </InputGroup>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={region || "all"}
              onValueChange={(v) => v && setRegion(v === "all" ? "" : v)}
              aria-label="Region"
            >
              <ToggleGroupItem value="all">All</ToggleGroupItem>
              {REGIONS.map((r) => (
                <ToggleGroupItem key={r} value={r}>{r}</ToggleGroupItem>
              ))}
            </ToggleGroup>
            <div className="flex items-center gap-2">
              <Switch id="partners" checked={partnersOnly} onCheckedChange={setPartnersOnly} />
              <Label htmlFor="partners" className="text-muted-foreground">VCT partner teams only</Label>
            </div>
          </div>
        </div>

        <p className="mt-6 mb-2 h-5 text-sm text-muted-foreground" aria-live="polite">
          {players && results.length > 0 && `${results.length} ${results.length === 1 ? "pro" : "pros"}${term ? ` matching “${term}”` : ""}`}
        </p>

        {error ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>Couldn't load the player list</EmptyTitle>
              <EmptyDescription>Reload the page to try again.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : !players ? (
          <div className="overflow-hidden rounded-lg border">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="flex items-center gap-3 border-b px-3 py-3 last:border-b-0">
                <Skeleton className="h-3.75 w-5" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3 w-40" />
                </div>
                <Skeleton className="h-8 w-28" />
              </div>
            ))}
          </div>
        ) : results.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon"><SearchXIcon /></EmptyMedia>
              <EmptyTitle>{term ? `No pro matching “${term}”` : "No pros in this filter"}</EmptyTitle>
              <EmptyDescription>They may not be in the list yet. Know their account? Add it on GitHub.</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="outline" size="sm" asChild>
                <a href={`${REPO}/issues/new/choose`}>Suggest a pro</a>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <>
            <ItemGroup className="gap-0 overflow-hidden rounded-lg border bg-card has-data-[size=sm]:gap-0">
              {results.slice(0, shown).map((p, i) => (
                <Fragment key={p.handle}>
                  {i > 0 && <ItemSeparator className="my-0" />}
                  <PlayerRow player={p} />
                </Fragment>
              ))}
            </ItemGroup>
            {results.length > shown && (
              <Button variant="outline" className="mt-3 w-full" onClick={() => setShown((n) => n + PAGE)}>
                Show {Math.min(PAGE, results.length - shown)} more of {results.length - shown}
              </Button>
            )}
          </>
        )}

        <footer className="mt-12 space-y-1.5 text-sm text-muted-foreground">
          <p>
            Missing a pro, or an account that isn't theirs?{" "}
            <a className="text-foreground underline" href={`${REPO}/issues/new/choose`}>Tell us on GitHub</a>.
          </p>
          <p>Some profiles are private on tracker.gg until the player makes them public there. Riot IDs change, so links always look up the current one.</p>
          <p>
            Data: <a className="text-foreground underline" href={REPO}>valorant-pro-players</a> (CC BY 4.0){version && `, release ${version}`}. Not
            affiliated with Riot Games or Tracker Network.
          </p>
        </footer>
      </main>
      <Toaster theme="dark" position="bottom-center" />
    </TooltipProvider>
  );
}
