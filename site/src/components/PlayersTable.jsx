import { ArrowDownIcon, ArrowUpIcon, ChevronsUpDownIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AccountActions } from "@/components/AccountActions";
import { Flag } from "@/components/Flag";
import { TeamLogo } from "@/components/TeamLogo";
import { countryName } from "@/lib/players";

// The player directory as a table: one fact per column, headers you can sort by, the tracker.gg
// button in a last column without a header. Narrow screens drop Country and Region (the flag
// moves next to the handle) instead of squeezing every column.
const COLUMNS = [
  { key: "player", label: "Player" },
  { key: "country", label: "Country", className: "max-sm:hidden" },
  { key: "team", label: "Team" },
  { key: "region", label: "Region", className: "max-md:hidden" },
];

const text = (s) => String(s || "");
const VALUE = {
  player: (p) => p._handle,
  country: (p) => (p.countryCode ? countryName(p.countryCode) : ""),
  team: (p) => text(p.team),
  region: (p) => text(p.region),
};

// Sorted copy; blanks (no team, no country) always last.
export function sortPlayers(players, sort) {
  if (!sort) return players;
  const get = VALUE[sort.key];
  const dir = sort.dir === "desc" ? -1 : 1;
  return [...players].sort((a, b) => {
    const x = get(a), y = get(b);
    if (!x !== !y) return x ? -1 : 1;
    return dir * x.localeCompare(y, "en", { sensitivity: "base" }) || a._handle.localeCompare(b._handle);
  });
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
    <Table className="table-fixed [&_tr>:first-child]:pl-3 sm:[&_tr>:first-child]:pl-4 [&_tr>:last-child]:pr-3 sm:[&_tr>:last-child]:pr-4">
      <colgroup>
        <col className="max-sm:w-[36%]" />
        <col className="w-44 max-sm:hidden" />
        <col className="sm:w-52" />
        <col className="w-28 max-md:hidden" />
        <col className="w-17 sm:w-40" />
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
                  <Flag code={p.countryCode} className="sm:hidden!" />
                  <span className="truncate" title={p.handle}>{p.handle}</span>
                  {alts > 0 && (
                    <Badge variant="secondary" className="shrink-0 tabular-nums" title={`${alts} more ${alts === 1 ? "account" : "accounts"}`}>
                      +{alts}
                    </Badge>
                  )}
                </span>
              </TableHead>
              <TableCell className="max-sm:hidden">
                {p.countryCode && (
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Flag code={p.countryCode} />
                    <span className="truncate text-muted-foreground">{countryName(p.countryCode)}</span>
                  </span>
                )}
              </TableCell>
              <TableCell>
                {p.teamCode && (
                  <span className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                    <TeamLogo code={p.teamCode} className="-ml-2 sm:-ml-1.5" />
                    <span className="truncate" title={p.team}>{p.team}</span>
                  </span>
                )}
              </TableCell>
              <TableCell className="text-muted-foreground max-md:hidden">{p.region}</TableCell>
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
