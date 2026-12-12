import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AccountActions } from "@/components/AccountActions";
import { Flag } from "@/components/Flag";
import { TeamLogo, hasTeamLogo } from "@/components/TeamLogo";
import { RegionLabel } from "@/components/RegionLogo";
import { countryName } from "@/lib/players";

// The player directory as a table: one fact per column, headers you can sort by, the tracker.gg
// button in a last column without a header. Narrow screens drop Country, then Region (the flag
// moves next to the handle) instead of squeezing every column.
// Widths: each fixed column fits its longest value (measured from the list: "Dominican Republic",
// "Rex Regum Qeon", "1,271 RR") plus the same 24px gap, so the space between columns is even and
// whatever is left goes to Player. From lg the table is always 961px wide (max-w-5xl), so its spare
// room is split evenly across the gaps instead of all landing after the handles.
const COLUMNS = [
  { key: "player", label: "Player" },
  { key: "country", label: "Country", className: "max-lg:hidden" },
  { key: "team", label: "Team" },
  { key: "region", label: "Region", className: "max-md:hidden" },
  { key: "peak", label: "Peak", numeric: true },
];

// Numbers read best highest first, so their first click sorts descending.
export const firstSortDir = (key) => (COLUMNS.find((c) => c.key === key)?.numeric ? "desc" : "asc");

const text = (s) => String(s || "");
const VALUE = {
  player: (p) => p._handle,
  country: (p) => (p.countryCode ? countryName(p.countryCode) : ""),
  team: (p) => text(p.team),
  region: (p) => text(p.region),
  // rank first, then RR, so an Immortal peak never outranks a Radiant one with less RR
  peak: (p) => (p.peak?.rr != null ? p.peak.tier * 1e5 + p.peak.rr : null),
};

const compare = (x, y) => (typeof x === "number" ? x - y : x.localeCompare(y, "en", { sensitivity: "base" }));

// Sorted copy; blanks (no team, no country, no peak) always last.
export function sortPlayers(players, sort) {
  if (!sort) return players;
  const get = VALUE[sort.key];
  const dir = sort.dir === "desc" ? -1 : 1;
  return [...players].sort((a, b) => {
    const x = get(a), y = get(b);
    const blankX = x == null || x === "", blankY = y == null || y === "";
    if (blankX !== blankY) return blankX ? 1 : -1;
    return (blankX ? 0 : dir * compare(x, y)) || a._handle.localeCompare(b._handle);
  });
}

function PeakCell({ peak }) {
  if (peak?.rr == null) return <span className="text-muted-foreground/60" title={peak ? "No RR on record" : "No public peak on record"}>—</span>;
  return <span className="tabular-nums">{peak.rr.toLocaleString("en")} RR</span>;
}

function SortHeader({ column, sort, onSort }) {
  const active = sort?.key === column.key;
  const Icon = !active ? ChevronsUpDownIcon : sort.dir === "asc" ? ArrowUpIcon : ArrowDownIcon;
  return (
    <TableHead
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
      className={column.className}
    >
      <button
        type="button"
        onClick={() => onSort(column.key)}
        className="-mx-1.5 inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:text-foreground"
        aria-pressed={active}
      >
        {column.label}
        <Icon className={"size-3.5" + (active ? "" : " opacity-50")} />
      </button>
    </TableHead>
  );
}

export function PlayersTable({ players, sort, onSort }) {
  return (
    <Table className="table-fixed [&_tr>*]:px-2 sm:[&_tr>*]:px-3 [&_tr>:first-child]:pl-3 sm:[&_tr>:first-child]:pl-4 [&_tr>:last-child]:pr-3 sm:[&_tr>:last-child]:pr-4">
      <colgroup>
        <col />
        <col className="w-49 max-lg:hidden" />
        <col className="w-16 sm:w-44 lg:w-47" />
        <col className="w-27 max-md:hidden lg:w-30" />
        <col className="w-20 sm:w-21 lg:w-24" />
        <col className="w-17 sm:w-41 lg:w-44" />
      </colgroup>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {COLUMNS.map((c) => <SortHeader key={c.key} column={c} sort={sort} onSort={onSort} />)}
          <TableHead><span className="sr-only">Tracker.gg</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {players.map((p) => {
          const alts = (p.accounts || []).length - 1;
          return (
            <TableRow key={p.handle} className="h-12">
              <TableHead scope="row" className="h-auto font-medium">
                <span className="flex min-w-0 items-center gap-2.5">
                  <Flag code={p.countryCode} className="lg:hidden!" />
                  <span className="truncate" title={p.handle}>{p.handle}</span>
                  {alts > 0 && (
                    <Badge variant="secondary" className="shrink-0 tabular-nums" title={`${alts} more ${alts === 1 ? "account" : "accounts"}`}>
                      +{alts}
                    </Badge>
                  )}
                </span>
              </TableHead>
              <TableCell className="max-lg:hidden">
                {p.countryCode && (
                  <span className="flex min-w-0 items-center gap-2.5" title={countryName(p.countryCode)}>
                    <Flag code={p.countryCode} />
                    <span className="truncate text-muted-foreground">{countryName(p.countryCode)}</span>
                  </span>
                )}
              </TableCell>
              <TableCell>
                {p.teamCode && hasTeamLogo(p.teamCode) && (
                  <span className="flex min-w-0 items-center gap-2" title={p.team}>
                    <TeamLogo code={p.teamCode} className="-ml-2 sm:-ml-1.5" />
                    {/* phones show the logo alone; the name stays for screen readers */}
                    <span className="truncate max-sm:sr-only">{p.team}</span>
                  </span>
                )}
                {p.teamCode && !hasTeamLogo(p.teamCode) && (
                  // No logo (not a partner team): an empty logo slot keeps the names in line on wider
                  // screens; phones, which show logos alone, show the team's code instead.
                  <span className="flex min-w-0 items-center gap-2" title={p.team}>
                    <span aria-hidden="true" className="-ml-1.5 h-6 w-9 shrink-0 max-sm:hidden" />
                    <span className="truncate max-sm:sr-only">{p.team}</span>
                    <span aria-hidden="true" className="truncate text-xs font-medium text-muted-foreground sm:hidden">{p.teamCode}</span>
                  </span>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground max-md:hidden"><RegionLabel region={p.region} /></TableCell>
              <TableCell>
                <PeakCell peak={p.peak} />
              </TableCell>
              <TableCell>
                <div className="flex justify-end">
                  <AccountActions player={p} />
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
