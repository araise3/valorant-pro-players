import { cn } from "@/lib/utils";

// The VCT league marks, the same files vlravg uses: Liquipedia's copies of Riot's league icons
// (VCT 2023 Americas League, VCT 2024 EMEA League dark mode, VCT 2023 Pacific League, VCT China),
// trimmed and shrunk to 64px. Decorative: the region's name always sits next to it.
const LOGOS = {
  Americas: "/images/regions/americas.png",
  EMEA: "/images/regions/emea.png",
  Pacific: "/images/regions/pacific.png",
  China: "/images/regions/china.png",
};

export function RegionLogo({ region, className }) {
  const src = LOGOS[region];
  if (!src) return null;
  return <img src={src} alt="" width={16} height={16} decoding="async" className={cn("size-4 shrink-0 object-contain", className)} />;
}

// A region's name with its mark in front, for table cells, menus and cards.
export function RegionLabel({ region, className }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <RegionLogo region={region} />
      {region}
    </span>
  );
}
