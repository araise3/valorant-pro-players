import { useState } from "react";
import { ChevronDownIcon, FlagIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Flag } from "@/components/Flag";
import { countryName } from "@/lib/players";

// Combobox of the countries in the list, most players first.
export function CountryPicker({ countries, value, onChange }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open} className="h-9 w-full justify-between font-normal sm:w-48">
          <span className="flex min-w-0 items-center gap-2">
            {value ? <Flag code={value} /> : <FlagIcon className="text-muted-foreground" />}
            <span className="truncate">{value ? countryName(value) : "All countries"}</span>
          </span>
          <ChevronDownIcon className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search country" />
          <CommandList>
            <CommandEmpty>No country found.</CommandEmpty>
            <CommandGroup>
              {/* the item's built-in check shows for data-checked; a second one split the free space and left the counts floating */}
              <CommandItem value="all countries" data-checked={!value} onSelect={() => { onChange(""); setOpen(false); }}>
                <FlagIcon />
                All countries
              </CommandItem>
              {countries.map((c) => (
                <CommandItem
                  key={c.code}
                  value={`${c.name} ${c.code}`}
                  data-checked={value === c.code}
                  className="[&>svg:last-child]:ml-0"
                  onSelect={() => { onChange(c.code); setOpen(false); }}
                >
                  <Flag code={c.code} />
                  <span className="truncate">{c.name}</span>
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">{c.count}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
