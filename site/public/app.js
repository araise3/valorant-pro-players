(() => {
  const PAGE = 60;
  // lucide external-link, as in vlravg's Tracker.gg pill
  const EXTERNAL_ICON = '<svg class="ext" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h3"/></svg>';
  const $ = (id) => document.getElementById(id);
  const q = $("q"), list = $("list"), status = $("status"), partnersOnly = $("partners");
  const regionButtons = [...document.querySelectorAll("[data-region]")];

  let players = [];
  let region = "";
  let shown = PAGE;

  // accents dropped, case-insensitive (same folding as the repo's handle check)
  const fold = (s) => String(s || "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("en");

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function flag(code) {
    const c = String(code || "").toLowerCase();
    if (!/^[a-z]{2}$/.test(c)) return el("span", "flag none");
    const img = el("img", "flag");
    img.src = `https://flagcdn.com/w40/${c}.png`;
    img.alt = c.toUpperCase();
    img.title = c.toUpperCase();
    img.loading = "lazy";
    return img;
  }

  // lower is better; null = no match
  function score(p, term) {
    if (!term) return 0;
    const h = p._handle;
    if (h === term) return 0;
    if (h.startsWith(term)) return 1;
    if (h.includes(term)) return 2;
    if (p._team.startsWith(term) || p._code === term) return 3;
    if (p._team.includes(term)) return 4;
    return null;
  }

  function filtered() {
    const term = fold(q.value.trim());
    const out = [];
    for (const p of players) {
      if (region && p.region !== region) continue;
      if (partnersOnly.checked && !p.teamCode) continue;
      const s = score(p, term);
      if (s != null) out.push([s, p]);
    }
    // best match first; with no search, VCT partner players first
    out.sort((a, b) => a[0] - b[0] || (term ? 0 : !a[1].teamCode - !b[1].teamCode) || a[1]._handle.localeCompare(b[1]._handle));
    return out.map((x) => x[1]);
  }

  async function copyRiotId(btn, puuid, riotEl) {
    btn.disabled = true;
    const label = btn.textContent;
    btn.textContent = "Looking up…";
    try {
      const res = await fetch("/api/account/" + puuid);
      if (!res.ok) throw new Error("HTTP " + res.status);
      const a = await res.json();
      const id = `${a.name}#${a.tag}`;
      riotEl.textContent = id;
      riotEl.hidden = false;
      try { await navigator.clipboard.writeText(id); btn.textContent = "Copied"; }
      catch { btn.textContent = label; }
    } catch {
      btn.textContent = "Try again";
    }
    setTimeout(() => { btn.disabled = false; if (btn.textContent !== "Try again") btn.textContent = label; }, 1800);
  }

  function row(p) {
    const li = el("li", "row");
    li.append(flag(p.countryCode));

    const who = el("div", "who");
    who.append(el("div", "handle", p.handle));
    const meta = el("div", "meta");
    if (p.teamCode) {
      const logo = el("img");
      logo.src = `/images/teams/${p.teamCode.toLowerCase()}.png`;
      logo.alt = "";
      logo.loading = "lazy";
      logo.onerror = () => logo.remove();
      meta.append(logo, el("span", null, p.team));
    } else {
      meta.append(el("span", null, "No VCT partner team"));
    }
    if (p.region) meta.append(el("span", null, "· " + p.region));
    const riot = el("span", "riot");
    riot.hidden = true;
    meta.append(riot);
    who.append(meta);
    li.append(who);

    const actions = el("div", "actions");
    (p.accounts || []).forEach((acc, i) => {
      // tracker.gg press-kit wordmark for the main account; alts get its square logo and a label
      const a = el("a", "btn tracker");
      a.href = "/go/" + acc.puuid;
      a.target = "_blank";
      a.rel = "noopener";
      a.setAttribute("aria-label", i === 0 ? `Open ${p.handle} on Tracker.gg` : `Open ${p.handle}'s alt account ${i} on Tracker.gg`);
      const logo = el("img", i === 0 ? "wordmark" : "mark");
      logo.src = "/tracker-gg.svg";
      logo.alt = "";
      a.append(logo);
      if (i > 0) a.append(el("span", null, `Alt ${i}`));
      a.insertAdjacentHTML("beforeend", EXTERNAL_ICON);
      actions.append(a);
    });
    const main = p.accounts?.[0]?.puuid;
    if (main) {
      const b = el("button", "btn", "Copy Riot ID");
      b.type = "button";
      b.title = `Copy ${p.handle}'s current Riot ID`;
      b.onclick = () => copyRiotId(b, main, riot);
      actions.append(b);
    }
    li.append(actions);
    return li;
  }

  function render() {
    const rows = filtered();
    list.replaceChildren(...rows.slice(0, shown).map(row));
    document.querySelector(".more")?.remove();
    if (rows.length > shown) {
      const more = el("button", "btn more", `Show ${Math.min(PAGE, rows.length - shown)} more of ${rows.length - shown}`);
      more.type = "button";
      more.onclick = () => { shown += PAGE; render(); };
      list.after(more);
    }
    const term = q.value.trim();
    status.textContent = rows.length
      ? `${rows.length} ${rows.length === 1 ? "pro" : "pros"}${term ? ` matching “${term}”` : ""}`
      : term ? `No pro matching “${term}”. They may not be listed yet.` : "No pros in this filter.";
  }

  function syncUrl() {
    const u = new URL(location.href);
    const term = q.value.trim();
    term ? u.searchParams.set("q", term) : u.searchParams.delete("q");
    region ? u.searchParams.set("region", region) : u.searchParams.delete("region");
    history.replaceState(null, "", u);
  }

  function update() { shown = PAGE; render(); syncUrl(); }

  function setRegion(r) {
    region = regionButtons.some((b) => b.dataset.region === r) ? r : "";
    for (const b of regionButtons) b.setAttribute("aria-pressed", String(b.dataset.region === region));
  }

  q.addEventListener("input", update);
  partnersOnly.addEventListener("change", update);
  for (const b of regionButtons) b.addEventListener("click", () => { setRegion(b.dataset.region); update(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== q) { e.preventDefault(); q.focus(); q.select(); }
    else if (e.key === "Escape" && document.activeElement === q && q.value) { q.value = ""; update(); }
  });

  const params = new URLSearchParams(location.search);
  q.value = params.get("q") || "";
  setRegion(params.get("region") || "");

  fetch("/api/players")
    .then((r) => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then((body) => {
      players = body.players.map((p) => ({ ...p, _handle: fold(p.handle), _team: fold(p.team), _code: fold(p.teamCode) }));
      $("count").textContent = players.length;
      if (body.version) $("version").textContent = `, release ${body.version}`;
      render();
    })
    .catch(() => { status.textContent = "Couldn't load the player list. Reload to try again."; });
})();
