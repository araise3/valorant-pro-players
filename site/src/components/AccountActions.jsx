import { ArrowUpRightIcon, ChevronDownIcon, CopyIcon, FingerprintIcon, LinkIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { copyPlayerLink, copyPuuid, copyRiotId } from "@/lib/account";

// tracker.gg press-kit logo (2878×512 wordmark; its left 512×512 is the square mark)
export function TrackerLogo({ compact }) {
  return <img src="/tracker-gg.svg" alt="" className={compact ? "size-3.5 object-cover object-left" : "h-3.5 w-auto"} />;
}

// Straight to tracker.gg when the Worker sent the account's current Riot ID; otherwise /go/<puuid>,
// which looks it up and redirects.
const trackerHref = (acc) =>
  acc.riotId ? `https://tracker.gg/valorant/profile/riot/${encodeURIComponent(acc.riotId)}/overview` : "/go/" + acc.puuid;

// tracker.gg button for the main account, and a menu with alt accounts, Copy Riot ID, Copy PUUID and Copy link.
// compact: the square logo only (team cards); rows switch to it on phones.
export function AccountActions({ player, compact = false, onRiotId }) {
  const accounts = player.accounts || [];
  if (!accounts.length) return null;
  const main = accounts[0];

  return (
    <ButtonGroup aria-label={`${player.handle}'s accounts`}>
      <Button variant="outline" size={compact ? "icon-sm" : "sm"} className={compact ? undefined : "max-sm:w-7 max-sm:px-0"} asChild>
        <a href={trackerHref(main)} target="_blank" rel="noopener" aria-label={`Open ${player.handle} on Tracker.gg`} title="Open on Tracker.gg">
          {compact ? (
            <TrackerLogo compact />
          ) : (
            <>
              {/* phones get the square mark so the team name has room */}
              <span className="contents sm:hidden"><TrackerLogo compact /></span>
              <span className="contents max-sm:hidden"><TrackerLogo /><ArrowUpRightIcon className="text-muted-foreground" /></span>
            </>
          )}
        </a>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon-sm" aria-label={`More for ${player.handle}`}>
            <ChevronDownIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuLabel>{player.handle}</DropdownMenuLabel>
          <DropdownMenuGroup>
            {accounts.map((acc, i) => (
              <DropdownMenuItem key={acc.puuid} asChild>
                <a href={trackerHref(acc)} target="_blank" rel="noopener">
                  <TrackerLogo compact />
                  {i === 0 ? "Main account" : `Alt account ${i}`}
                  <ArrowUpRightIcon className="ml-auto" />
                </a>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem
              onSelect={async () => {
                const id = await copyRiotId(player.handle, main.puuid, main.riotId);
                if (id) onRiotId?.(id);
              }}
            >
              <CopyIcon />
              Copy Riot ID
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => copyPuuid(player.handle, main.puuid)}>
              <FingerprintIcon />
              Copy PUUID
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => copyPlayerLink(player.handle)}>
              <LinkIcon />
              Copy link to {player.handle}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  );
}
