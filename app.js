/* GHSFL Rankings. A static, read-only view of the league's public points data.
   Data comes live from the official tracker (GitHub Pages, CORS-open), so this
   site never needs rebuilding when results change. No build step, no libraries. */
(() => {
  "use strict";

  const DATA = "https://ghsfl.github.io/GHSFL.Points/data/";
  const QUAL_EVENTS = 3; // tournaments needed for the Individual Championships (plus points at least once)
  const params = new URLSearchParams(location.search);
  const season = params.get("season") || "current";
  const base = season === "current" ? DATA : `${DATA}${encodeURIComponent(season)}/`;

  const main = document.getElementById("main");
  const cache = {};
  const ui = { gender: "M", q: "", school: "", qualifiedOnly: false };

  /* ---------- helpers ---------- */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ordinal = (n) => { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  const placeNum = (p) => { const n = parseInt(p, 10); return Number.isFinite(n) ? n : null; };
  const placeText = (p) => (placeNum(p) ? ordinal(placeNum(p)) : esc(p || "—"));
  const genderName = (g) => (g === "F" ? "Women" : "Men");
  const fullName = (f) => `${f.Firstname} ${f.Lastname}`;
  const schoolHref = (c) => `#/school/${encodeURIComponent(c)}`;
  const qualified = (f) => f.TotalPoints > 0 && Object.keys(f.PointsPerRound).length >= QUAL_EVENTS;
  const stage = (t) => ({ 2: "Final", 4: "Semifinal", 8: "Quarterfinal" }[t] || `Table of ${t}`);
  const isBye = (b) => !b.FotlId || !b.FotrId || b.FotlName === "BYE BYE" || b.FotrName === "BYE BYE";

  async function load(name) {
    if (!cache[name]) {
      cache[name] = fetch(base + name, { cache: "no-cache" }).then((r) => {
        if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
        return r.json();
      });
    }
    return cache[name];
  }

  /* Rank a list by points; equal points share a rank (1, 2, 2, 4). */
  function ranked(list) {
    const sorted = [...list].sort((a, b) => b.TotalPoints - a.TotalPoints || a.Lastname.localeCompare(b.Lastname) || a.Firstname.localeCompare(b.Firstname));
    let rank = 0, prev = null;
    return sorted.map((f, i) => { if (f.TotalPoints !== prev) { rank = i + 1; prev = f.TotalPoints; } return { f, rank }; });
  }

  function roundsHeld(fencers) {
    const s = new Set();
    fencers.forEach((f) => Object.keys(f.PointsPerRound).forEach((r) => s.add(+r)));
    return [...s].sort((a, b) => a - b);
  }

  function schoolTable(fencers, gender) {
    const m = new Map();
    fencers.filter((f) => !gender || f.Gender === gender).forEach((f) => {
      const e = m.get(f.Club) || { club: f.Club, points: 0, fencers: 0, qualifiers: 0 };
      e.points += f.TotalPoints; e.fencers += 1; if (qualified(f)) e.qualifiers += 1;
      m.set(f.Club, e);
    });
    const rows = [...m.values()].sort((a, b) => b.points - a.points || a.club.localeCompare(b.club));
    let rank = 0, prev = null;
    rows.forEach((r, i) => { if (r.points !== prev) { rank = i + 1; prev = r.points; } r.rank = rank; });
    return rows;
  }

  /* All unique DE bouts of one gender in one tournament round. */
  function boutsFor(elims, fencersById, round, gender) {
    const seen = new Map();
    for (const [id, byRound] of Object.entries(elims)) {
      const f = fencersById.get(+id);
      if (!f || f.Gender !== gender) continue;
      for (const b of byRound[round] || []) {
        const key = `${b.Round}:${Math.min(b.FotlId, b.FotrId)}:${Math.max(b.FotlId, b.FotrId)}`;
        if (!seen.has(key)) seen.set(key, b);
      }
    }
    return [...seen.values()];
  }

  function side(b, id) {
    const left = b.FotlId === id;
    return { me: left ? b.FotlScore : b.FotrScore, them: left ? b.FotrScore : b.FotlScore, oppId: left ? b.FotrId : b.FotlId, oppName: left ? b.FotrName : b.FotlName };
  }

  /* ---------- views ---------- */
  function setNav(name) {
    document.querySelectorAll("[data-nav]").forEach((a) => {
      if (a.dataset.nav === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }

  function genderTabs() {
    return `<div class="tabs" role="group" aria-label="Event">${["M", "F"].map((g) => `<button type="button" data-gender="${g}" aria-pressed="${ui.gender === g}">${genderName(g)}</button>`).join("")}</div>`;
  }

  async function viewStandings() {
    setNav("standings");
    const info = await load("fencer-info.json");
    const all = info.FencerPoints;
    const held = roundsHeld(all);
    const schools = [...new Set(all.map((f) => f.Club))].sort();
    const field = all.filter((f) => f.Gender === ui.gender);
    const rows = ranked(field);
    const leader = rows[0];
    const nQual = field.filter(qualified).length;
    const q = ui.q.trim().toLowerCase();
    const shown = rows.filter(({ f }) =>
      (!q || fullName(f).toLowerCase().includes(q)) && (!ui.school || f.Club === ui.school) && (!ui.qualifiedOnly || qualified(f)));
    const filtered = q || ui.school || ui.qualifiedOnly;
    const rounds = Array.from({ length: info.NumRounds }, (_, i) => i + 1);
    const medal = ["var(--gold)", "var(--silver)", "var(--bronze)"];

    main.innerHTML = `
      <p class="kicker">Season standings</p>
      <h1>${genderName(ui.gender)}'s individual rankings</h1>
      <p class="dek">After <strong>${held.length} of ${info.NumRounds}</strong> rounds${leader && leader.f.TotalPoints ? `, <strong>${esc(fullName(leader.f))}</strong> (${esc(leader.f.Club)}) leads with ${leader.f.TotalPoints} points` : ""}. <strong>${nQual}</strong> of ${field.length} ${genderName(ui.gender).toLowerCase()} have qualified for the Individual Championships.</p>
      <div class="controls">
        ${genderTabs()}
        <input type="search" id="q" placeholder="Find a fencer" value="${esc(ui.q)}" aria-label="Find a fencer">
        <select id="school" aria-label="School"><option value="">All schools</option>${schools.map((s) => `<option${s === ui.school ? " selected" : ""}>${esc(s)}</option>`).join("")}</select>
        <label class="check"><input type="checkbox" id="qual"${ui.qualifiedOnly ? " checked" : ""}> Qualified only</label>
      </div>
      ${!filtered && rows.length >= 3 && rows[0].f.TotalPoints ? `<div class="podium">${rows.slice(0, 3).map(({ f, rank }, i) => `
        <a href="#/fencer/${f.FencerId}" style="--c:${medal[i]}"><div class="place">${ordinal(rank)}</div><div class="name">${esc(fullName(f))}</div><div class="meta">${esc(f.Club)}</div><div class="pts">${f.TotalPoints} points</div></a>`).join("")}</div>` : ""}
      <div class="table-wrap"><table>
        <thead><tr><th class="num">#</th><th>Fencer</th><th class="hide-sm">School</th><th class="num">Points</th>${rounds.map((r) => `<th class="num hide-sm">R${r}</th>`).join("")}<th>Champs</th></tr></thead>
        <tbody>${shown.map(({ f, rank }) => `<tr>
          <td class="rank num">${rank}</td>
          <td class="name"><a href="#/fencer/${f.FencerId}">${esc(fullName(f))}</a><span class="sub">${esc(f.Club)}</span></td>
          <td class="hide-sm"><a href="${schoolHref(f.Club)}">${esc(f.Club)}</a></td>
          <td class="num total">${f.TotalPoints}</td>
          ${rounds.map((r) => { const p = f.PointsPerRound[r]; return p === undefined ? `<td class="num round none hide-sm">–</td>` : `<td class="num round hide-sm${p === 0 ? " zero" : ""}">${p}<span class="place">${placeText(f.PlacesPerRound[r])}</span></td>`; }).join("")}
          <td>${qualified(f) ? `<span class="q">Qualified</span>` : ""}</td>
        </tr>`).join("") || `<tr><td colspan="${5 + rounds.length}" class="empty">No fencers match.</td></tr>`}</tbody>
      </table></div>
      <p class="note">Points per round, with the place finished underneath. A dash means the fencer didn't compete that round. To qualify for the Individual Championships a fencer needs ${QUAL_EVENTS} tournaments and points (a top-16 finish) at least once.</p>`;

    bindGender(viewStandings);
    const qi = document.getElementById("q");
    qi.addEventListener("input", () => { ui.q = qi.value; const pos = qi.selectionStart; viewStandings().then(() => { const n = document.getElementById("q"); n.focus(); n.setSelectionRange(pos, pos); }); });
    document.getElementById("school").addEventListener("change", (e) => { ui.school = e.target.value; viewStandings(); });
    document.getElementById("qual").addEventListener("change", (e) => { ui.qualifiedOnly = e.target.checked; viewStandings(); });
  }

  function bindGender(rerender) {
    main.querySelectorAll("[data-gender]").forEach((b) => b.addEventListener("click", () => { ui.gender = b.dataset.gender; rerender(); }));
  }

  async function viewSchools() {
    setNav("schools");
    const info = await load("fencer-info.json");
    const all = info.FencerPoints;
    const block = (title, rows) => {
      const top = rows[0]?.points || 1;
      return `<section><h3>${title}</h3><div class="table-wrap"><table>
        <thead><tr><th class="num">#</th><th>School</th><th class="num">Points</th><th class="num" title="Qualified for the Individual Championships">Qual.</th></tr></thead>
        <tbody>${rows.map((r) => `<tr><td class="rank num">${r.rank}</td><td class="name"><a href="${schoolHref(r.club)}">${esc(r.club)}</a><div class="bar"><i style="width:${(100 * r.points / top).toFixed(1)}%"></i></div></td><td class="num total">${r.points}</td><td class="num">${r.qualifiers}</td></tr>`).join("")}</tbody></table></div></section>`;
    };
    const combined = schoolTable(all);
    main.innerHTML = `
      <p class="kicker">School standings</p>
      <h1>Schools</h1>
      <p class="dek">A school's score is the sum of its fencers' points. <strong>${esc(combined[0]?.club || "")}</strong> leads the combined table with ${combined[0]?.points || 0} points across ${combined.length} schools.</p>
      <div class="grid3">${block("Combined", combined)}${block("Men", schoolTable(all, "M"))}${block("Women", schoolTable(all, "F"))}</div>`;
  }

  async function viewSchool(club) {
    setNav("schools");
    const info = await load("fencer-info.json");
    const all = info.FencerPoints;
    const roster = all.filter((f) => f.Club === club);
    if (!roster.length) return notFound();
    const combined = schoolTable(all).find((r) => r.club === club);
    const rankIn = {}; ["M", "F"].forEach((g) => ranked(all.filter((f) => f.Gender === g)).forEach(({ f, rank }) => (rankIn[f.FencerId] = rank)));
    const team = (g) => {
      const list = ranked(roster.filter((f) => f.Gender === g));
      if (!list.length) return `<section><h3>${genderName(g)}</h3><p class="empty">No ${genderName(g).toLowerCase()} this season.</p></section>`;
      return `<section><h3>${genderName(g)} · ${list.reduce((s, x) => s + x.f.TotalPoints, 0)} pts</h3><div class="table-wrap"><table>
        <thead><tr><th>Fencer</th><th class="num">League rank</th><th class="num">Points</th><th class="num">Events</th><th></th></tr></thead>
        <tbody>${list.map(({ f }) => `<tr><td class="name"><a href="#/fencer/${f.FencerId}">${esc(fullName(f))}</a></td><td class="num">${f.TotalPoints ? ordinal(rankIn[f.FencerId]) : "–"}</td><td class="num total">${f.TotalPoints}</td><td class="num">${Object.keys(f.PointsPerRound).length}</td><td>${qualified(f) ? `<span class="q">Qualified</span>` : ""}</td></tr>`).join("")}</tbody></table></div></section>`;
    };
    main.innerHTML = `
      <a class="back" href="#/schools">← All schools</a>
      <p class="kicker">School</p>
      <h1>${esc(club)}</h1>
      <div class="stats">
        <div class="stat"><b>${ordinal(combined.rank)}</b><span>Combined rank</span></div>
        <div class="stat"><b>${combined.points}</b><span>Points</span></div>
        <div class="stat"><b>${roster.length}</b><span>Fencers</span></div>
        <div class="stat"><b>${combined.qualifiers}</b><span>Qualified for Champs</span></div>
      </div>
      <div class="grid2">${team("M")}${team("F")}</div>`;
  }

  async function viewRounds() {
    setNav("rounds");
    const info = await load("fencer-info.json");
    const all = info.FencerPoints;
    const held = roundsHeld(all);
    const winner = (r, g) => all.find((f) => f.Gender === g && placeNum(f.PlacesPerRound[r]) === 1);
    main.innerHTML = `
      <p class="kicker">Tournaments</p>
      <h1>Rounds</h1>
      <p class="dek">${held.length} of ${info.NumRounds} rounds fenced this season.</p>
      <div class="rounds-list">${Array.from({ length: info.NumRounds }, (_, i) => i + 1).map((r) => {
        if (!held.includes(r)) return `<div class="card" style="opacity:.55"><h3>Round ${r}</h3><p>Not yet fenced</p></div>`;
        const n = all.filter((f) => f.PlacesPerRound[r] !== undefined).length;
        const m = winner(r, "M"), w = winner(r, "F");
        return `<a href="#/round/${r}" class="card"><h3>Round ${r}</h3><p>${n} fencers</p>${m ? `<p>Men: <strong style="color:var(--ink)">${esc(fullName(m))}</strong></p>` : ""}${w ? `<p>Women: <strong style="color:var(--ink)">${esc(fullName(w))}</strong></p>` : ""}</a>`;
      }).join("")}</div>`;
  }

  async function viewRound(r) {
    setNav("rounds");
    main.innerHTML = `<p class="loading">Loading round ${r}…</p>`;
    const [info, pools, elims] = await Promise.all([load("fencer-info.json"), load("pools-info.json"), load("elim-info.json")]);
    const all = info.FencerPoints;
    const byId = new Map(all.map((f) => [f.FencerId, f]));
    const entrants = all.filter((f) => f.Gender === ui.gender && f.PlacesPerRound[r] !== undefined)
      .sort((a, b) => (placeNum(a.PlacesPerRound[r]) ?? 1e9) - (placeNum(b.PlacesPerRound[r]) ?? 1e9) || a.Lastname.localeCompare(b.Lastname));
    if (!all.some((f) => f.PlacesPerRound[r] !== undefined)) return notFound();
    const bouts = boutsFor(elims, byId, r, ui.gender);
    const pool = (f) => (pools[f.FencerId]?.Pools || []).find((p) => p.RoundNumber === r);
    const nameLink = (id, name) => (byId.get(id) ? `<a href="#/fencer/${id}">${esc(name)}</a>` : esc(name));

    const match = (b) => {
      if (!b) return `<div class="match"><div><span>—</span></div><div><span>—</span></div></div>`;
      const lw = b.FotlScore > b.FotrScore;
      const row = (id, name, score, w) => `<div class="${w ? "w" : ""}"><span>${isBye(b) && name === "BYE BYE" ? "Bye" : nameLink(id, name)}</span><span>${isBye(b) ? "" : score}</span></div>`;
      return `<div class="match">${row(b.FotlId, b.FotlName, b.FotlScore, lw)}${row(b.FotrId, b.FotrName, b.FotrScore, !lw)}</div>`;
    };
    // A league round is sometimes fenced as several separate tournaments (e.g. two
    // sites), each with its own bracket and winner. Split the bouts into connected
    // brackets so each tournament gets its own last eight.
    const winnerOf = (b) => (b.FotlScore > b.FotrScore ? b.FotlId : b.FotrId);
    const parent = new Map();
    const find = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const join = (a, b) => { [a, b].forEach((x) => { if (!parent.has(x)) parent.set(x, x); }); parent.set(find(a), find(b)); };
    bouts.filter((b) => !isBye(b)).forEach((b) => join(b.FotlId, b.FotrId));
    const groups = new Map();
    bouts.filter((b) => !isBye(b)).forEach((b) => { const k = find(b.FotlId); (groups.get(k) || groups.set(k, []).get(k)).push(b); });
    const brackets = [...groups.values()].map((list) => {
      const final = list.find((b) => b.Round === 2);
      const semis = list.filter((b) => b.Round === 4);
      const qfs = list.filter((b) => b.Round === 8);
      const semisOrdered = final ? [...semis].sort((a) => ([a.FotlId, a.FotrId].includes(winnerOf(final)) ? -1 : 1)) : semis;
      const qfOrdered = semisOrdered.flatMap((sf) => qfs.filter((q) => [sf.FotlId, sf.FotrId].includes(winnerOf(q))));
      qfs.forEach((q) => { if (!qfOrdered.includes(q)) qfOrdered.push(q); });
      return { final, semis: semisOrdered, qfs: qfOrdered, size: list.length, champ: final ? byId.get(winnerOf(final)) : null };
    }).filter((b) => b.final || b.semis.length).sort((a, b) => b.size - a.size);
    const champs = brackets.map((b) => b.champ).filter(Boolean);
    const many = brackets.length > 1;
    const bracketHtml = (b, i) => `${many ? `<h3 style="margin-top:${i ? 34 : 0}px">Tournament ${String.fromCharCode(65 + i)}${b.champ ? ` · won by ${esc(fullName(b.champ))}` : ""}</h3>` : ""}<div class="bracket">
        <div class="col"><div class="col-title">Quarterfinals</div>${b.qfs.map(match).join("") || `<p class="note">No quarterfinals</p>`}</div>
        <div class="col"><div class="col-title">Semifinals</div>${b.semis.map(match).join("")}</div>
        <div class="col"><div class="col-title">Final</div>${match(b.final)}</div>
      </div>`;
    const winnersText = champs.length ? `. ${champs.map((c) => `<strong>${esc(fullName(c))}</strong> (${esc(c.Club)})`).join(" and ")} won${many ? " their tournaments" : ""}` : "";

    main.innerHTML = `
      <a class="back" href="#/rounds">← All rounds</a>
      <p class="kicker">Round ${r}</p>
      <h1>${genderName(ui.gender)}'s results</h1>
      <p class="dek">${entrants.length} ${genderName(ui.gender).toLowerCase()} fenced${many ? ` in ${brackets.length} separate tournaments` : ""}${winnersText}.</p>
      <div class="controls">${genderTabs()}</div>
      ${brackets.length ? `<h2>The last eight</h2>${brackets.map(bracketHtml).join("")}` : ""}
      <h2>Final placings</h2>
      <div class="table-wrap"><table>
        <thead><tr><th class="num">Place</th><th>Fencer</th><th class="hide-sm">School</th><th class="num">Points</th><th class="num hide-sm">Pool V–D</th><th class="num hide-sm">Ind.</th></tr></thead>
        <tbody>${entrants.map((f) => { const p = pool(f); return `<tr>
          <td class="rank num">${esc(f.PlacesPerRound[r])}</td>
          <td class="name"><a href="#/fencer/${f.FencerId}">${esc(fullName(f))}</a><span class="sub">${esc(f.Club)}</span></td>
          <td class="hide-sm"><a href="${schoolHref(f.Club)}">${esc(f.Club)}</a></td>
          <td class="num total">${f.PointsPerRound[r] ?? 0}</td>
          <td class="num hide-sm">${p ? `${p.Victories}–${p.Matches - p.Victories}` : "–"}</td>
          <td class="num hide-sm">${p ? (p.Scored - p.Received > 0 ? "+" : "") + (p.Scored - p.Received) : "–"}</td></tr>`; }).join("")}</tbody>
      </table></div>
      <p class="note">${many ? "Places are within each fencer's own tournament, so two fencers can share a place. " : ""}Pool V–D: pool wins and defeats. Ind.: touches scored minus touches received in pools.</p>`;
    bindGender(() => viewRound(r));
  }

  async function viewFencer(id) {
    setNav("standings");
    main.innerHTML = `<p class="loading">Loading…</p>`;
    const [info, pools, elims] = await Promise.all([load("fencer-info.json"), load("pools-info.json"), load("elim-info.json")]);
    const all = info.FencerPoints;
    const byId = new Map(all.map((f) => [f.FencerId, f]));
    const f = byId.get(id);
    if (!f) return notFound();
    const rank = ranked(all.filter((x) => x.Gender === f.Gender)).find((x) => x.f.FencerId === id).rank;
    const myPools = pools[id]?.Pools || [];
    const myElims = elims[id] || {};
    const rounds = Object.keys(f.PlacesPerRound).map(Number).sort((a, b) => a - b);
    const pv = myPools.reduce((s, p) => s + p.Victories, 0), pm = myPools.reduce((s, p) => s + p.Matches, 0);
    const ind = myPools.reduce((s, p) => s + p.Scored - p.Received, 0);
    let dw = 0, dl = 0;
    Object.values(myElims).flat().forEach((b) => { if (isBye(b)) return; const s = side(b, id); s.me > s.them ? dw++ : dl++; });
    const events = rounds.length;
    const status = qualified(f)
      ? `<div class="callout ok"><strong>Qualified</strong> for the Individual Championships.</div>`
      : `<div class="callout">Not yet qualified for the Individual Championships: ${[events < QUAL_EVENTS ? `needs ${QUAL_EVENTS - events} more tournament${QUAL_EVENTS - events > 1 ? "s" : ""}` : "", f.TotalPoints <= 0 ? "needs a top-16 finish" : ""].filter(Boolean).join(" and ")}.</div>`;

    const card = (r) => {
      const p = myPools.find((x) => x.RoundNumber === r);
      const bouts = (myElims[r] || []).slice().sort((a, b) => b.Round - a.Round);
      return `<article class="card round-card">
        <header><div><div class="col-title">Round ${r}</div><div class="big">${placeText(f.PlacesPerRound[r])}</div></div><div class="pts">${f.PointsPerRound[r] ?? 0} pts</div></header>
        ${p ? `<p class="note">Pools: <strong style="color:var(--ink)">${p.Victories}–${p.Matches - p.Victories}</strong>, ${p.Scored} touches scored, ${p.Received} received (${p.Scored - p.Received > 0 ? "+" : ""}${p.Scored - p.Received})</p>` : ""}
        ${bouts.length ? `<ul class="bouts">${bouts.map((b) => {
          if (isBye(b)) return `<li><span class="stage">${stage(b.Round)}</span><span>Bye</span><span></span></li>`;
          const s = side(b, id); const opp = byId.get(s.oppId);
          return `<li><span class="stage">${stage(b.Round)}</span><span>${opp ? `<a href="#/fencer/${s.oppId}">${esc(s.oppName)}</a>` : esc(s.oppName)}${opp ? ` <span class="note">${esc(opp.Club)}</span>` : ""}</span><span class="${s.me > s.them ? "won" : "lost"}">${s.me > s.them ? "W" : "L"} ${s.me}–${s.them}</span></li>`;
        }).join("")}</ul>` : `<p class="note">Did not reach the elimination rounds.</p>`}
      </article>`;
    };

    main.innerHTML = `
      <a class="back" href="#/">← Standings</a>
      <p class="kicker">${genderName(f.Gender)} · <a href="${schoolHref(f.Club)}">${esc(f.Club)}</a></p>
      <h1>${esc(fullName(f))}</h1>
      <div class="stats">
        <div class="stat"><b>${f.TotalPoints ? ordinal(rank) : "–"}</b><span>${genderName(f.Gender)}'s ranking</span></div>
        <div class="stat"><b>${f.TotalPoints}</b><span>Points</span></div>
        <div class="stat"><b>${events}</b><span>Tournaments</span></div>
        <div class="stat"><b>${pv}–${pm - pv}</b><span>Pool bouts (${ind > 0 ? "+" : ""}${ind})</span></div>
        <div class="stat"><b>${dw}–${dl}</b><span>Elimination bouts</span></div>
      </div>
      ${status}
      <h2>Round by round</h2>
      <div class="grid2">${rounds.map(card).join("") || `<p class="empty">No results yet.</p>`}</div>`;
  }

  function notFound() {
    main.innerHTML = `<p class="kicker">Not found</p><h1>Nothing here</h1><p class="dek">That page doesn't exist for this season. <a href="#/">Back to the standings</a>.</p>`;
  }

  /* ---------- routing ---------- */
  async function route() {
    const parts = location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
    try {
      if (!parts[0]) await viewStandings();
      else if (parts[0] === "schools") await viewSchools();
      else if (parts[0] === "school") await viewSchool(parts[1]);
      else if (parts[0] === "rounds") await viewRounds();
      else if (parts[0] === "round") await viewRound(+parts[1]);
      else if (parts[0] === "fencer") await viewFencer(+parts[1]);
      else notFound();
    } catch (e) {
      main.innerHTML = `<p class="kicker">Couldn't load results</p><h1>Something went wrong</h1><p class="dek">The league's data didn't load (${esc(e.message)}). Try again in a minute.</p>`;
      console.error(e);
    }
  }

  async function init() {
    // Season picker: "current" plus past seasons listed by the tracker.
    const sel = document.getElementById("season");
    let past = [];
    try { past = await fetch(DATA + "seasons.json", { cache: "no-cache" }).then((r) => r.json()); } catch (e) { /* only current */ }
    let currentLabel = "Current season";
    try {
      const d = new Date((await fetch(DATA + "fencer-info.json", { cache: "no-cache" }).then((r) => r.json())).LastUpdated);
      const y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1;
      currentLabel = `${y}–${String(y + 1).slice(2)}`;
    } catch (e) { /* keep generic label */ }
    sel.innerHTML = [`<option value="current">${currentLabel}</option>`, ...past.map((s) => `<option value="${esc(s)}">${esc(s.replace("-20", "–"))}</option>`)].join("");
    sel.value = season;
    sel.addEventListener("change", () => { location.search = sel.value === "current" ? "" : `?season=${encodeURIComponent(sel.value)}`; });

    const info = await load("fencer-info.json");
    const d = new Date(info.LastUpdated);
    document.getElementById("updated").textContent = `Results last updated ${d.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })} at ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}.`;
    window.addEventListener("hashchange", () => { route(); window.scrollTo(0, 0); });
    route();
  }

  init();
})();
