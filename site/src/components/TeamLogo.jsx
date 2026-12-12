import { useState } from "react";
import { cn } from "@/lib/utils";
import sizes from "@/lib/logo-sizes.json";

// Team logo, sized optically (scripts/normalize-logos.py, Sanity's "logo soup" method) so a
// 4:1 wordmark and a tall crest look equally big, and centered in a slot of fixed width so
// the team names next to it line up. The size is known before the image loads.
// size "sm": table cells (base 18px in a 36×24 slot). "lg": team cards (base 30px in 48×40).
const SLOTS = {
  sm: { base: 18, w: 36, h: 24, className: "h-6 w-9" },
  lg: { base: 30, w: 48, h: 40, className: "h-10 w-12" },
};

// Teams with a logo in public/images/teams (sized in logo-sizes.json); the others show their name only.
export const hasTeamLogo = (code) => !!code && code.toLowerCase() in sizes;

export function TeamLogo({ code, size = "sm", className }) {
  const [failed, setFailed] = useState(false);
  if (!code) return null;
  const key = code.toLowerCase();
  const slot = SLOTS[size];
  const [kw, kh] = sizes[key] || [1, 1];
  let w = kw * slot.base;
  let h = kh * slot.base;
  const fit = Math.min(1, slot.w / w, slot.h / h); // never overflow the slot
  w = Math.round(w * fit);
  h = Math.round(h * fit);

  return (
    <span aria-hidden="true" className={cn("inline-flex shrink-0 items-center justify-center", slot.className, className)}>
      {!failed && (
        <img src={`/images/teams/${key}.png`} alt="" width={w} height={h} onError={() => setFailed(true)} style={{ width: w, height: h }} />
      )}
    </span>
  );
}
