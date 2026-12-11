import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia } from "@/components/ui/item";
import { AccountActions } from "@/components/AccountActions";
import { Flag } from "@/components/Flag";
import { TeamLogo } from "@/components/TeamLogo";

// One pro: flag, handle, team and region on the left; the tracker.gg button on the right.
// Stays one row on a phone: the text truncates, the button never wraps under it.
// showRegion is off when the list is already filtered to one region.
export function PlayerRow({ player, showRegion = true }) {
  const [riotId, setRiotId] = useState(null);
  const alts = (player.accounts || []).length - 1;
  const team = player.teamCode ? player.team : "No partner team";

  return (
    <Item size="sm" role="listitem" className="flex-nowrap rounded-none px-4">
      <ItemMedia className="self-center! translate-y-0!">
        <Flag code={player.countryCode} />
      </ItemMedia>
      <ItemContent className="min-w-0 gap-0.5">
        <div data-slot="item-title" className="flex min-w-0 items-center gap-2 text-[15px] leading-snug font-medium">
          <span className="truncate" title={player.handle}>{player.handle}</span>
          {alts > 0 && <Badge variant="secondary" className="shrink-0 tabular-nums">{alts === 1 ? "1 alt" : `${alts} alts`}</Badge>}
        </div>
        <ItemDescription className="flex min-w-0 items-center gap-1.5">
          {player.teamCode && <TeamLogo code={player.teamCode} inline />}
          <span className="truncate" title={team}>
            {team}
            {showRegion && player.region && <span className="text-muted-foreground/70"> · {player.region}</span>}
          </span>
          {riotId && <span className="shrink-0 font-mono text-xs text-foreground max-sm:hidden">{riotId}</span>}
        </ItemDescription>
      </ItemContent>
      <ItemActions className="shrink-0">
        <AccountActions player={player} onRiotId={setRiotId} />
      </ItemActions>
    </Item>
  );
}
