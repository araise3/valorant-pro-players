import { useState } from "react";
import { ArrowUpRightIcon, CheckIcon, CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

function Flag({ code }) {
  const c = String(code || "").toLowerCase();
  if (!/^[a-z]{2}$/.test(c)) return <span className="block h-3.75 w-5 rounded-xs bg-muted" />;
  return (
    <img
      src={`https://flagcdn.com/w40/${c}.png`}
      alt={c.toUpperCase()}
      title={c.toUpperCase()}
      loading="lazy"
      className="block h-3.75 w-5 rounded-xs object-cover"
    />
  );
}

function TeamLogo({ code }) {
  const [failed, setFailed] = useState(false);
  if (!code || failed) return null;
  return <img src={`/images/teams/${code.toLowerCase()}.png`} alt="" loading="lazy" onError={() => setFailed(true)} className="size-4 object-contain" />;
}

// tracker.gg press-kit logo (2878×512 wordmark; its left 512×512 is the square mark)
function TrackerLogo({ compact }) {
  return <img src="/tracker-gg.svg" alt="" className={compact ? "size-3.5 object-cover object-left" : "h-3.5 w-auto"} />;
}

function CopyRiotId({ handle, puuid, onResolved }) {
  const [state, setState] = useState("idle"); // idle | loading | done

  async function copy() {
    setState("loading");
    try {
      const res = await fetch("/api/account/" + puuid);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const { name, tag } = await res.json();
      const id = `${name}#${tag}`;
      onResolved(id);
      try {
        await navigator.clipboard.writeText(id);
        toast.success(`Copied ${id}`, { description: `${handle}'s current Riot ID` });
      } catch {
        toast(`${handle} is ${id}`);
      }
      setState("done");
      setTimeout(() => setState("idle"), 1800);
    } catch {
      toast.error("Couldn't look up the Riot ID", { description: "Try again in a minute." });
      setState("idle");
    }
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" onClick={copy} disabled={state === "loading"} aria-label={`Copy ${handle}'s current Riot ID`}>
          {state === "done" ? <CheckIcon /> : <CopyIcon />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>Copy Riot ID</TooltipContent>
    </Tooltip>
  );
}

export function PlayerRow({ player }) {
  const [riotId, setRiotId] = useState(null);
  const accounts = player.accounts || [];

  return (
    <Item size="sm" role="listitem" className="rounded-none hover:bg-muted/40">
      <ItemMedia>
        <Flag code={player.countryCode} />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="text-base">{player.handle}</ItemTitle>
        <ItemDescription className="flex min-w-0 items-center gap-1.5 truncate">
          <TeamLogo code={player.teamCode} />
          <span className="truncate">{player.team || "No VCT partner team"}</span>
          {player.region && <span aria-hidden="true">·</span>}
          {player.region && <span>{player.region}</span>}
          {riotId && <span className="truncate font-mono text-xs text-foreground">{riotId}</span>}
        </ItemDescription>
      </ItemContent>
      <ItemActions className="max-sm:basis-full max-sm:pl-7.5">
        {accounts.map((acc, i) => (
          <Button key={acc.puuid} variant="outline" size="sm" asChild>
            <a
              href={"/go/" + acc.puuid}
              target="_blank"
              rel="noopener"
              aria-label={i === 0 ? `Open ${player.handle} on Tracker.gg` : `Open ${player.handle}'s alt account ${i} on Tracker.gg`}
            >
              <TrackerLogo compact={i > 0} />
              {i > 0 && <span>Alt {i}</span>}
              <ArrowUpRightIcon className="text-muted-foreground" />
            </a>
          </Button>
        ))}
        {accounts[0] && <CopyRiotId handle={player.handle} puuid={accounts[0].puuid} onResolved={setRiotId} />}
      </ItemActions>
    </Item>
  );
}
