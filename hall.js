/* Clash Hall of Fame. Reads the public Clash sheet and draws the pages.
   Pages: #/  #/inductees  #/inductee/<id>  #/champions  #/champion/<event code>  #/records */
(function () {
  "use strict";
  const CFG = window.HALL_CONFIG;
  const ART = window.CLASH_ART || {};
  const app = document.getElementById("app");
  let H = null; // everything read from the sheet

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => { const s = String(v ?? "").replace(/,/g, "").trim(); return s === "" ? NaN : parseFloat(s); };
  const yes = (v) => /^true$/i.test(String(v).trim());
  const list = (s) => String(s || "").split(",").map((x) => x.trim()).filter(Boolean);
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const show = (v) => Number.isInteger(v) ? v.toLocaleString("en-US") : Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2);
  // Some teams are numbered in the sheet ("1. Spit Or Swallow"). The number is for drafting, so it's left off here.
  const teamName = (t) => String(t).replace(/^\d+\.?\s+(?=\S)/, "").replace(/\.$/, "");
  const gameName = (g) => {
    const s = String(g).toLowerCase();
    return s.includes("valorant") ? "Valorant" : s.includes("rivals") ? "Marvel Rivals" : s.includes("league") ? "League of Legends" : s.includes("overwatch") ? "Overwatch" : String(g).trim();
  };
  const profile = (id) => `${CFG.mainSite}/#/player/${encodeURIComponent(id)}`;

  function parseCSV(text) {
    const rows = []; let row = [], f = "", q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c !== '"') f += c; else if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(f); f = ""; }
      else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
      else if (c !== "\r") f += c;
    }
    if (f !== "" || row.length) { row.push(f); rows.push(row); }
    return rows;
  }
  async function tab(name) {
    const res = await fetch(`https://docs.google.com/spreadsheets/d/${CFG.sheetId}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(name)}`);
    if (!res.ok) throw new Error(`The "${name}" tab didn't load (${res.status}).`);
    return parseCSV(await res.text());
  }
  const objects = ([head, ...body]) => body.filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));

  // ---------- pictures ----------
  function pictureUrl(text) {
    const t = String(text || "").trim();
    const drive = /^https:\/\/drive\.google\.com\//i.test(t) && (t.match(/\/d\/([\w-]+)/) || t.match(/[?&]id=([\w-]+)/));
    if (drive) return `https://lh3.googleusercontent.com/d/${drive[1]}=w600`;
    if (/^https:\/\//i.test(t)) return t;
    return /^[\w .-]+$/.test(t) ? `${CFG.mainSite}/assets/players/${encodeURIComponent(t)}` : "";
  }
  const face = (name, picture) => {
    const src = pictureUrl(picture);
    return `<span class="face"><span aria-hidden="true">${esc(([...String(name)][0] || "").toUpperCase())}</span>${src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</span>`;
  };
  const artUrl = (file) => !file ? "" : /^https:/.test(file) ? file : `${CFG.mainSite}/assets/${file}`;
  function crest(e) {
    const teams = (ART.teams || {})[e.code] || {};
    return artUrl(teams[Object.keys(teams).find((k) => slug(k) === slug(e.winner))]);
  }
  // Logos uploaded on the Admin page replace the built-in ones. If they don't answer quickly, the built-in ones are used.
  async function uploadedLogos() {
    try {
      const res = await fetch(`${CFG.supabaseUrl}/rest/v1/site_art?select=event_code,team,url`, { headers: { apikey: CFG.supabaseKey }, signal: AbortSignal.timeout(4000) });
      if (!res.ok) return;
      ART.teams = ART.teams || {};
      (await res.json()).forEach((a) => {
        if (!a.team || !a.url) return;
        const teams = (ART.teams[a.event_code] = ART.teams[a.event_code] || {});
        teams[Object.keys(teams).find((k) => slug(k) === slug(a.team)) || a.team] = a.url;
      });
    } catch (err) { /* built-in logos are used */ }
  }
  // Team colour, plus black or white text, whichever is easier to read on it.
  function paint(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex || "")) return "";
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
    return `--team:${hex};--ink:${.2126 * r + .7152 * g + .0722 * b > .179 ? "#0b0d1c" : "#fff"};`;
  }

  // ---------- reading the sheet ----------
  async function load() {
    const names = ["Events", "Players", "PlayerRecords", "Rosters", "Colors", "Stats", "Records"];
    const [raw, inducted] = await Promise.all([
      Promise.all(names.map(tab)).then((all) => Object.fromEntries(names.map((n, i) => [n, all[i]]))),
      tab("Inductees").catch(() => []), uploadedLogos(),
    ]);
    const h = { players: new Map() };
    const colors = new Map(objects(raw.Colors).map((c) => [`${c.Event}|${c.Team}`, c.Hex]));
    const rosters = objects(raw.Rosters);

    objects(raw.Players).forEach((p) => h.players.set(p["Discord ID"], { id: p["Discord ID"], name: p["Display Name"] || p["Discord ID"], picture: p.Picture, played: 0, won: [] }));
    objects(raw.PlayerRecords).forEach((r) => {
      const p = h.players.get(r["Discord ID"]);
      if (p) { p.played = num(r.Appearances) || 0; p.won = list(r["Events Won"]); }
    });
    h.name = (id, other) => (h.players.get(id) || {}).name || other || id;

    h.champions = objects(raw.Events).filter((e) => e["Winning Team"] && !yes(e.Canceled)).map((e) => {
      const squad = new Map();
      rosters.filter((r) => r.Event === e.Event && r.Team === e["Winning Team"]).forEach((r) => {
        const was = squad.get(r["Discord ID"]);
        squad.set(r["Discord ID"], { id: r["Discord ID"], name: h.name(r["Discord ID"], r.Name), picture: (h.players.get(r["Discord ID"]) || {}).picture, sub: yes(r.Sub) && (!was || was.sub) });
      });
      return {
        code: e.Code, event: e.Event, games: list(e.Game).map(gameName), dates: e.Dates, year: (e.Dates.match(/\d{4}/) || [""])[0],
        winner: e["Winning Team"], runnerUp: e["Runner Up"], notes: e.Notes, color: colors.get(`${e.Event}|${e["Winning Team"]}`), squad: [...squad.values()],
      };
    }).reverse(); // newest first
    h.byEvent = new Map(h.champions.map((c) => [c.event, c]));

    // Standing records: the best three people in one event, and in one round, each counted once at their best.
    // Averages and "fewest deaths" are left to the leaderboards on the main site.
    const sets = new Map();
    objects(raw.Records).forEach((r) => {
      const value = num(r.Value);
      if (!isFinite(value) || /^avg|deaths/i.test(r.Category)) return;
      const key = `${r.Game}|${r.Type}|${r.Category}`;
      if (!sets.has(key)) sets.set(key, { game: gameName(r.Game), round: /round/i.test(r.Type), what: r.Category.replace(" Dealt", ""), rows: [] });
      const p = h.players.get(r["Discord ID"]) || {};
      const spot = rosters.find((x) => x.Event === r.Event && x["Discord ID"] === r["Discord ID"] && list(x.Game).map(gameName).includes(gameName(r.Game)));
      sets.get(key).rows.push({ id: r["Discord ID"], name: p.name || r.Player, picture: p.picture, event: r.Event, team: spot ? spot.Team : "", color: spot && colors.get(`${r.Event}|${spot.Team}`), value });
    });
    const best = [...sets.values()].map(({ rows, ...set }) => {
      // The sheet keeps the top 5 rows per event. When one person fills several of them, someone lower down may be missing,
      // so nothing below that event's last row is shown.
      const floor = Math.max(0, ...[...new Set(rows.map((x) => x.event))].map((ev) => {
        const mine = rows.filter((x) => x.event === ev);
        return new Set(mine.map((x) => x.id)).size < 5 ? Math.min(...mine.map((x) => x.value)) : 0;
      }));
      const top = [];
      rows.sort((x, y) => y.value - x.value).forEach((x) => { if (x.value >= floor && !top.some((t) => t.id === x.id)) top.push(x); });
      top.forEach((x) => { x.rank = 1 + top.filter((t) => t.value > x.value).length; });
      const shown = top.filter((x) => x.rank <= 3);
      return { ...set, top: shown, value: shown[0].value, holders: shown.filter((x) => x.rank === 1) };
    });
    h.records = best;

    // Stats columns repeat names ("Kills"), so each game starts at its own first column.
    const [head, ...body] = raw.Stats;
    const at = { "Valorant": head.indexOf("K"), "Marvel Rivals": head.indexOf("Kills"), "League of Legends": head.lastIndexOf("Kills") };
    h.career = (id) => {
      const out = new Map();
      body.filter((r) => r[4] === id).forEach((r) => {
        const game = gameName(r[1]), k = at[game];
        if (!(k >= 0)) return;
        const t = out.get(game) || { maps: 0, kills: 0, assists: 0 };
        t.maps += num(r[5]) || 0; t.kills += num(r[k]) || 0; t.assists += num(r[k + 2]) || 0;
        out.set(game, t);
      });
      return [...out];
    };

    // Google answers with a different tab when "Inductees" doesn't exist, so check the headings first.
    const rows = inducted.length && inducted[0].includes("Reason") && inducted[0].includes("Year") ? objects(inducted) : [];
    h.inductees = [...rows, ...(window.HALL_SAMPLE || [])].filter((r) => r.Name || r["Discord ID"]).map((r) => {
      const p = h.players.get(r["Discord ID"]);
      const name = (p && p.name) || r.Name;
      return { key: p ? p.id : slug(name), player: p, name, year: r.Year, reason: r.Reason, picture: r.Picture || (p && p.picture) };
    }).sort((a, b) => num(b.year) - num(a.year) || a.name.localeCompare(b.name));
    return h;
  }

  // ---------- pieces ----------
  const banner = (c, i) => {
    const logo = crest(c);
    return `<li><a class="banner" href="#/champion/${encodeURIComponent(c.code)}" style="${paint(c.color)}--i:${i}">
      <span class="event">${esc(c.event)}</span>${logo ? `<span class="crest"><img src="${esc(logo)}" alt=""></span>` : ""}
      <span class="big${logo ? "" : " alone"}">${esc(teamName(c.winner))}</span></a></li>`;
  };
  // One shelf per year, newest first. Every shelf uses the fullest year's banner size, so they line up.
  const shelves = (drop) => {
    const years = [...new Set(H.champions.map((c) => c.year))].sort((a, b) => b - a);
    const of = (y) => H.champions.filter((c) => c.year === y);
    return `<div class="shelves${drop ? " drop" : ""}" style="--most:${Math.max(...years.map((y) => of(y).length))}">${years.map((y) => `<section class="shelf"><h2>${esc(y)}</h2><ul class="rafters">${of(y).map((c) => banner(c, H.champions.indexOf(c))).join("")}</ul></section>`).join("")}</div>`;
  };
  const plaque = (p) => `<a class="plaque" href="#/inductee/${encodeURIComponent(p.key)}">${face(p.name, p.picture)}<span>
    <h3>${esc(p.name)}</h3><p class="won">Inducted ${esc(p.year)}${p.player && p.player.won.length ? `, ${count(p.player.won.length, "title", "titles")}` : ""}</p><p>${esc(p.reason)}</p></span></a>`;
  const nobodyYet = `<div class="awaiting"><strong>The first class hasn't been announced yet</strong>Inductees are chosen by the Clash team.</div>`;
  const recordRow = (r) => `<li><span class="what">${esc(r.what)}</span><span class="who">${r.holders.filter((o, i, all) => all.findIndex((x) => x.id === o.id) === i).map((o) => `<a href="${esc(profile(o.id))}">${esc(o.name)}</a>`).join(", ")}</span><span class="where">${esc([...new Set(r.holders.map((o) => o.event))].join(", "))}</span><span class="big">${show(r.value)}</span></li>`;
  // Records page: the holder on their team's color, then second and third.
  const recordCard = (r) => `<li class="rec"><h4>${esc(r.what)}</h4>
    ${r.holders.map((o) => `<a class="holder" href="${esc(profile(o.id))}" style="${paint(o.color)}">${face(o.name, o.picture)}<span class="big">${show(o.value)}</span><span class="by"><span class="nm">${esc(o.name)}</span><span>${esc([teamName(o.team), o.event].filter(Boolean).join(", "))}</span></span></a>`).join("")}
    <ol class="chasers">${r.top.filter((o) => o.rank > 1).map((o) => `<li><span class="rk">${o.rank === 2 ? "2nd" : "3rd"}</span><a href="${esc(profile(o.id))}">${face(o.name, o.picture)}<span><span class="nm">${esc(o.name)}</span><span class="quiet">${esc(o.event)}</span></span></a><span class="big">${show(o.value)}</span></li>`).join("")}</ol></li>`;
  function titles() {
    const winners = [...H.players.values()].filter((p) => p.won.length).sort((a, b) => a.name.localeCompare(b.name));
    const most = Math.max(...winners.map((p) => p.won.length));
    return `<ol class="titles">${[...new Set(winners.map((p) => p.won.length))].sort((a, b) => b - a).map((n) => `<li><span class="big">${count(n, "title", "titles")}</span>
      <ul class="names${n === most ? " most" : ""}">${winners.filter((p) => p.won.length === n).map((p) => `<li><a href="${esc(profile(p.id))}" title="${esc(p.won.join(", "))}">${n === most ? face(p.name, p.picture) : ""}${esc(p.name)}</a></li>`).join("")}</ul></li>`).join("")}</ol>`;
  }

  // ---------- pages ----------
  const PAGES = {
    home: () => ({ html: `<section class="room lead" style="margin-top:0"><h1>Hall of Fame</h1><p>${count(H.champions.length, "champion", "champions")} crowned since ${esc(H.champions[H.champions.length - 1].year)}. Every winning team hangs here in its own colors.</p></section>
      ${shelves(true)}
      <section class="room"><h2>Inductees</h2><p class="quiet">Hand-picked by the Clash team for what they brought to Clash.</p>${H.inductees.length ? `<div class="plaques">${H.inductees.slice(0, 6).map(plaque).join("")}</div>` : nobodyYet}</section>
      <section class="room"><h2>Most titles</h2>${titles()}</section>` }),

    inductees: () => ({ title: "Inductees", html: `<section class="room lead" style="margin-top:0"><h1>Inductees</h1><p>Hand-picked by the Clash team for what they brought to Clash.</p>${H.inductees.length ? "" : nobodyYet}</section>
      ${[...new Set(H.inductees.map((p) => p.year))].map((y) => `<section class="room"><h2>Class of ${esc(y)}</h2><div class="plaques">${H.inductees.filter((p) => p.year === y).map(plaque).join("")}</div></section>`).join("")}` }),

    inductee: (key) => {
      const p = H.inductees.find((x) => x.key === key);
      if (!p) return null;
      const held = p.player ? H.records.filter((r) => r.holders.some((o) => o.id === p.player.id)) : [];
      const career = p.player ? H.career(p.player.id) : [];
      return { title: p.name, html: `<section class="room person" style="margin-top:0">${face(p.name, p.picture)}<div><h1>${esc(p.name)}</h1><p class="class">Class of ${esc(p.year)}</p><p class="why">${esc(p.reason)}</p>
        ${p.player ? `<dl class="facts"><div><dt>Titles</dt><dd>${p.player.won.length}</dd></div><div><dt>Events played</dt><dd>${p.player.played}</dd></div></dl><p style="margin-top:22px"><a href="${esc(profile(p.player.id))}">Full profile on Clash Classic</a></p>` : ""}</div></section>
        ${p.player && p.player.won.length ? `<section class="room"><h2>Titles won</h2><ul class="wins">${p.player.won.map((ev) => { const c = H.byEvent.get(ev); return c ? `<li style="${paint(c.color)}"><span class="swatch"></span><a href="#/champion/${encodeURIComponent(c.code)}">${esc(ev)}</a><span class="quiet">${esc(teamName(c.winner))}, ${esc(c.year)}</span></li>` : `<li>${esc(ev)}</li>`; }).join("")}</ul></section>` : ""}
        ${held.length ? `<section class="room"><h2>Records held</h2><ul class="recs">${held.map((r) => recordRow({ ...r, what: `${r.what}, ${r.game}, one ${r.round ? "round" : "event"}` })).join("")}</ul></section>` : ""}
        ${career.map(([game, t]) => `<section class="room"><h2>${esc(game)}</h2><dl class="facts"><div><dt>Maps</dt><dd>${show(t.maps)}</dd></div><div><dt>Kills</dt><dd>${show(t.kills)}</dd></div><div><dt>Assists</dt><dd>${show(t.assists)}</dd></div></dl></section>`).join("")}` };
    },

    champions: () => ({ title: "Champions", html: `<section class="room lead" style="margin-top:0"><h1>Champions</h1><p>Pick a banner to see the team that won it.</p></section>${shelves(false)}<section class="room"><h2>Most titles</h2>${titles()}</section>` }),

    champion: (code) => {
      const c = H.champions.find((x) => x.code === code);
      if (!c) return null;
      const logo = crest(c), held = H.records.filter((r) => r.holders.some((o) => o.event === c.event && c.squad.some((s) => s.id === o.id)));
      return { title: teamName(c.winner), html: `<section class="champ" style="${paint(c.color)}"><div class="in"><div><h1>${esc(teamName(c.winner))}</h1><p>Champions of ${esc(c.event)}, ${esc(c.year)}. ${esc(c.games.join(", "))}.${c.runnerUp ? ` ${esc(teamName(c.runnerUp))} finished second.` : ""}</p></div>${logo ? `<img src="${esc(logo)}" alt="${esc(teamName(c.winner))} logo">` : ""}</div></section>
        <section class="room"><h2>The team</h2><ul class="squad">${c.squad.map((s) => `<li><a href="${esc(profile(s.id))}">${face(s.name, s.picture)}<span class="nm">${esc(s.name)}</span></a>${s.sub ? '<span class="quiet">Substitute</span>' : ""}</li>`).join("")}</ul></section>
        ${held.length ? `<section class="room"><h2>Records they set that still stand</h2><ul class="recs">${held.map((r) => recordRow({ ...r, what: `${r.what}, ${r.game}, one ${r.round ? "round" : "event"}` })).join("")}</ul></section>` : ""}
        <section class="room"><p><a href="${esc(`${CFG.mainSite}/#/event/${encodeURIComponent(c.code)}`)}">See everything from ${esc(c.event)} on Clash Classic</a></p></section>` };
    },

    records: (pick) => {
      const games = [...new Set(H.records.map((r) => r.game))];
      const game = games.find((g) => slug(g) === pick) || games[0];
      const block = (rs, head) => rs.length ? `<section class="room"><h2>${head}</h2><ul class="cards">${rs.map(recordCard).join("")}</ul></section>` : "";
      const rs = H.records.filter((r) => r.game === game);
      return { title: "Records", html: `<section class="room lead" style="margin-top:0"><h1>Records</h1><p>The best anyone has done, shown in the colors of the team they did it with. Substitutes aren't counted.</p>
        <nav class="games" aria-label="Game">${games.map((g) => `<a href="#/records/${slug(g)}"${g === game ? ' aria-current="page"' : ""}>${esc(g)}</a>`).join("")}</nav></section>
        <div class="flush">${block(rs.filter((r) => !r.round), "Best in one event")}${block(rs.filter((r) => r.round), "Best in one round")}</div>` };
    },
  };

  let was = "";
  function route() {
    if (!H) return;
    if (location.hash === "#app") return;
    const [page = "home", ...rest] = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    let arg = rest.join("/");
    try { arg = decodeURIComponent(arg); } catch (err) { /* keep it as typed */ }
    const out = Object.hasOwn(PAGES, page) ? PAGES[page](arg) : null;
    app.innerHTML = out ? out.html : `<p class="status">That page isn't in the hall. <a href="#/">See the champions</a></p>`;
    document.title = out && out.title ? `${out.title} | Clash Hall of Fame` : "Clash Hall of Fame";
    const here = { inductee: "inductees", champion: "champions" }[page] || page;
    document.querySelectorAll("[data-nav]").forEach((a) => a.dataset.nav === here ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"));
    // Switching games on the Records page keeps your place.
    if (page !== "records" || was !== "records") window.scrollTo({ top: 0, behavior: "instant" });
    was = page;
  }
  // A picture that won't load is taken away, so the initial or team name shows instead.
  document.addEventListener("error", (ev) => { if (ev.target.tagName === "IMG" && app.contains(ev.target)) ev.target.remove(); }, true);
  window.addEventListener("hashchange", route);

  // sample.js holds made-up inductees for previewing on this computer. It's never published.
  const sample = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? new Promise((done) => {
    const s = document.createElement("script");
    s.src = "sample.js"; s.onload = s.onerror = done; document.head.append(s);
  }) : null;
  Promise.resolve(sample).then(load).then((h) => { H = h; route(); }).catch((err) => {
    console.error(err);
    app.innerHTML = `<p class="status">The hall's data didn't load. Check your connection, then reload the page.</p>`;
  });
})();
