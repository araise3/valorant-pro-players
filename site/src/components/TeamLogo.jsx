import { useState } from "react";
import { cn } from "@/lib/utils";
import ratios from "@/lib/logo-ratios.json";

// Team logos are marks of different shapes (wide wordmarks like NRG's 4:1, tall crests like FUT's),
// so they're always shown whole: object-contain, no rounding or clipping. Their size is known
// before the image loads (logo-ratios.json), so the text next to them never moves.
// inline: 16px tall, as wide as the logo needs up to 40px (list rows). Otherwise a 40px box (cards).
export function TeamLogo({ code, inline = false, className }) {
  const [failed, setFailed] = useState(false);
  if (!code) return null;
  const key = code.toLowerCase();
  const src = `/images/teams/${key}.png`;

  if (inline) {
    const width = Math.min(40, Math.round(16 * (ratios[key] || 1)));
    if (failed) return <span aria-hidden="true" className={cn("h-4 shrink-0", className)} style={{ width }} />;
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        width={width}
        height={16}
        onError={() => setFailed(true)}
        className={cn("h-4 shrink-0 object-contain", className)}
        style={{ width }}
      />
    );
  }

  return (
    <span aria-hidden="true" className={cn("inline-flex size-10 shrink-0 items-center justify-center", className)}>
      {failed ? (
        <span className="text-[10px] font-semibold text-muted-foreground">{code}</span>
      ) : (
        <img src={src} alt="" onError={() => setFailed(true)} className="max-h-full max-w-full object-contain" />
      )}
    </span>
  );
}
