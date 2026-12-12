import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AccountActions } from "@/components/AccountActions";
import { Flag } from "@/components/Flag";
import { TeamLogo } from "@/components/TeamLogo";
import { RegionLabel } from "@/components/RegionLogo";
import { fold } from "@/lib/players";

// One card per VCT partner team with each player's tracker links.
export function TeamsView({ teams, query }) {
  const term = fold(query.trim());
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {teams.map((t) => (
        <Card key={t.code} size="sm" className="gap-3">
          <CardHeader className="flex items-center gap-3">
            <TeamLogo code={t.code} size="lg" />
            <div className="grid min-w-0 flex-1 gap-0.5">
              <CardTitle className="truncate" title={t.name}>{t.name}</CardTitle>
              <CardDescription><RegionLabel region={t.region} className="gap-1.5 [&_img]:size-3.5" /></CardDescription>
            </div>
            <Badge variant="secondary" className="tabular-nums" title={`${t.players.length} ${t.players.length === 1 ? "player" : "players"} listed`}>{t.players.length}</Badge>
          </CardHeader>
          <CardContent className="px-2">
            <ul className="flex flex-col">
              {t.players.map((p) => (
                <li
                  key={p.handle}
                  className={
                    "flex items-center gap-2.5 rounded-md px-2 py-1.5" +
                    (term && p._handle.includes(term) ? " bg-muted/60" : "")
                  }
                >
                  <Flag code={p.countryCode} />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium" title={p.handle}>{p.handle}</span>
                  <AccountActions player={p} compact />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
