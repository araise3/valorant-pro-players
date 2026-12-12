import { useState } from "react";
import { CheckIcon, ChevronDownIcon, FlagIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Flag } from "@/components/Flag";
import { cn } from "@/lib/utils";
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
              <CommandItem value="all countries" onSelect={() => { onChange(""); setOpen(false); }}>
                <FlagIcon />
                All countries
                <CheckIcon className={cn("ml-auto", value ? "opacity-0" : "opacity-100")} />
              </CommandItem>
              {countries.map((c) => (
                <CommandItem key={c.code} value={`${c.name} ${c.code}`} onSelect={() => { onChange(c.code); setOpen(false); }}>
                  <Flag code={c.code} />
                  <span className="truncate">{c.name}</span>
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">{c.count}</span>
                  <CheckIcon className={cn(value === c.code ? "opacity-100" : "opacity-0")} />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
