import { GlobeIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { countryName } from "@/lib/players";

// SVG flags from the flag-icons package (bundled, so they render at once and look the same everywhere).
// 20x14, not 20x15: an even height centres on a whole pixel in rows of even height. At 15px the flag
// sat at x.5px and visibly jumped when a menu's open animation ended and it snapped to the grid.
export function Flag({ code, className }) {
  const name = countryName(code);
  if (!code || !/^[A-Z]{2}$/.test(code)) {
    return (
      <span title={name} className={cn("inline-flex h-3.5 w-5 shrink-0 items-center justify-center rounded-[3px] bg-muted text-muted-foreground", className)}>
        <GlobeIcon className="size-3" aria-hidden="true" />
        <span className="sr-only">{name}</span>
      </span>
    );
  }
  return (
    <span
      role="img"
      aria-label={name}
      title={name}
      className={cn(`fi fi-${code.toLowerCase()} h-3.5! w-5! shrink-0 rounded-[3px] bg-cover! shadow-[0_0_0_1px_rgb(255_255_255/0.08)]`, className)}
    />
  );
}
