import { toast } from "sonner";

const cache = new Map(); // puuid -> "Name#TAG"

// Current Riot ID of an account in the list (the Worker looks it up through vlravg).
export async function riotIdOf(puuid) {
  if (cache.has(puuid)) return cache.get(puuid);
  const res = await fetch("/api/account/" + puuid);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const { name, tag } = await res.json();
  const id = `${name}#${tag}`;
  cache.set(puuid, id);
  return id;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

// known: the Riot ID /api/players already sent, so most copies need no lookup
export async function copyRiotId(handle, puuid, known) {
  if (known) {
    if (await copy(known)) toast.success(`Copied ${known}`, { description: `${handle}'s current Riot ID` });
    else toast(`${handle} is ${known}`);
    return known;
  }
  const pending = toast.loading(`Looking up ${handle}'s Riot ID…`);
  try {
    const id = await riotIdOf(puuid);
    if (await copy(id)) toast.success(`Copied ${id}`, { id: pending, description: `${handle}'s current Riot ID` });
    else toast(`${handle} is ${id}`, { id: pending });
    return id;
  } catch {
    toast.error("Couldn't look up the Riot ID", { id: pending, description: "Try again in a minute." });
    return null;
  }
}

// The PUUID never changes, unlike the Riot ID: the stable way to refer to an account.
export async function copyPuuid(handle, puuid) {
  if (await copy(puuid)) toast.success("Copied PUUID", { description: `${handle}'s main account: ${puuid.slice(0, 8)}…` });
  else toast(puuid);
}

export async function copyPlayerLink(handle) {
  const url = new URL("/", location.origin);
  url.searchParams.set("q", handle);
  if (await copy(url.href)) toast.success(`Copied link to ${handle}`);
  else toast(url.href);
}
