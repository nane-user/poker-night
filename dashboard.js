import { sb, rpc, friendly, syncClock, serverNow, parseTs } from "./api.js";
import { keepAwake, awakeEnabled, setAwakeEnabled } from "./wake.js";
import { openAvatarPicker } from "./avatar-picker.js";
import { withAv, avEmoji, avatarOf } from "./avatars.js";
import { themeButtons } from "./themes.js";
import { ico, ornament } from "./icons.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Number(n).toLocaleString("fr-FR");
const pad = (n) => String(n).padStart(2, "0");

let toastTimer;
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2800);
}

function fmtTime(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

// Durée écoulée depuis le démarrage du tournoi, au format h:mm
function fmtElapsed(ms) {
  const m = Math.max(0, Math.floor(ms / 60000));
  return `${Math.floor(m / 60)}:${pad(m % 60)}`;
}

/* Plan de table : une table ovale par table tirée au sort, les joueurs autour avec leur numéro de siège.
   Le siège n°1 est en haut, les suivants dans le sens horaire. */
export function seatTables(players, uid) {
  const seated = players.filter((p) => p.table_no != null)
    .sort((a, b) => a.table_no - b.table_no || a.seat_no - b.seat_no);
  const tables = [...new Set(seated.map((p) => p.table_no))];
  return tables.map((n) => {
    const group = seated.filter((p) => p.table_no === n);
    const count = group.length;
    const spots = group.map((p, i) => {
      const ang = (-90 + (360 / count) * i) * (Math.PI / 180);
      const x = 50 + 38 * Math.cos(ang), y = 50 + 38 * Math.sin(ang);
      return `<div class="sp${p.user_id === uid ? " me" : ""}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%">
        <span class="sp-av">${esc(avEmoji(p) || [...p.nickname][0].toUpperCase())}<b class="sp-no" title="Siège ${p.seat_no}">${p.seat_no}</b></span>
        <span class="sp-nm">${esc(p.nickname)}</span></div>`;
    }).join("");
    return `<div class="tbl"><div class="tbl-oval" role="group" aria-label="Table ${n}, ${count} joueur${count > 1 ? "s" : ""}">
      <div class="tbl-felt"><span>TABLE ${n}</span><small>${count} joueur${count > 1 ? "s" : ""}</small></div>${spots}</div></div>`;
  }).join("");
}

/* Les pauses sont des "niveaux" côté base : on numérote uniquement les niveaux de jeu */
const playNo = (levels, lvl) => levels.filter((l) => !l.is_break && l.level <= lvl).length;
const byLevel = (levels, n) => levels.find((l) => l.level === n);
const canRebuy = (t) => t.rebuys_allowed && (t.rebuy_until_level == null || t.current_level <= t.rebuy_until_level);
const canRebuyFor = (t, p) => canRebuy(t) && (t.max_rebuys_per_player == null || p.rebuys < t.max_rebuys_per_player);
const blindsText = (l) => `${fmt(l.small_blind)} / ${fmt(l.big_blind)}${l.ante ? ` · ante ${fmt(l.ante)}` : ""}`;

/* ----- prizepool : buy-in × (inscrits + recaves) ----- */
const money = (n) => `${Number(n).toLocaleString("fr-FR", { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 })} €`;
const ordinal = (i) => (i === 1 ? "1er" : `${i}e`);
const poolOf = (t, players) => Number(t.buy_in) * (players.length + players.reduce((a, p) => a + p.rebuys, 0));
const calcPayouts = (pool, buy, pcs, mode, step) => {
  if (mode === "winner_refund") return pool > buy ? [Math.round((pool - buy) * 100) / 100, buy] : [pool];
  const raw = pcs.map((pc) => Math.round(pool * Number(pc)) / 100);
  if (!(step > 0) || !raw.length) return raw;
  const r = raw.map((x, i) => (i ? Math.round(x / step) * step : 0));
  r[0] = Math.round((pool - r.reduce((a, b) => a + b, 0)) * 100) / 100; // le 1er absorbe le reste : le total reste exact
  return r;
};
const payouts = (t, players) => calcPayouts(poolOf(t, players), Number(t.buy_in), t.payout_percents || [], t.payout_mode, Number(t.payout_round) || 0);
const gainsLine = (pool, pcs, mode, buy, step) => calcPayouts(pool, buy, pcs, mode, step).map((g, i) => `${ordinal(i + 1)} ${money(g)}`).join(" · ");

/* Classement : joueurs en jeu, puis éliminés du plus récent au plus ancien (place décroissante) */
function standings(players) {
  const active = players.filter((p) => p.status === "active");
  const out = players.filter((p) => p.status === "eliminated" && p.eliminated_at)
    .sort((a, b) => parseTs(b.eliminated_at) - parseTs(a.eliminated_at));
  return { active, out: out.map((p, i) => ({ p, place: active.length + i + 1 })) };
}

const PRESETS = { 1: [100], 2: [65, 35], 3: [50, 30, 20], 4: [45, 27, 17, 11], 5: [40, 25, 18, 10, 7] };
function defaultSplit(n) {
  if (PRESETS[n]) return PRESETS[n];
  const w = Array.from({ length: n }, (_, i) => n - i), s = w.reduce((a, b) => a + b, 0);
  const arr = w.map((x) => Math.round((x * 1000) / s) / 10);
  arr[0] = Math.round((100 - arr.slice(1).reduce((a, b) => a + b, 0)) * 10) / 10;
  return arr;
}
const pzInput = (v, i) => `<label>${ordinal(i + 1)}<input inputmode="decimal" data-pc="${i}" value="${v}"></label>`;
function prizeCard(t, players) {
  const pcs = t.payout_percents && t.payout_percents.length ? t.payout_percents : [100];
  const sum = pcs.reduce((a, x) => a + Number(x), 0);
  return `<div class="sh-card" data-pool="${poolOf(t, players)}"><h3>Prizepool</h3>
    <div class="pz"><label>Buy-in par joueur (€)<input id="pz-buyin" inputmode="decimal" value="${t.buy_in}"></label>
    <label>Places payées<input id="pz-n" inputmode="numeric" value="${pcs.length}"></label></div>
    <div class="pz"><label>Répartition<select id="pz-mode"><option value="percent"${t.payout_mode !== "winner_refund" ? " selected" : ""}>Pourcentages</option><option value="winner_refund"${t.payout_mode === "winner_refund" ? " selected" : ""}>1er gagne tout, 2e remboursé</option></select></label>
    <label>Arrondir les gains à<select id="pz-round">${[[0, "Aucun"], [1, "1 €"], [5, "5 €"], [10, "10 €"]].map(([v, n]) => `<option value="${v}"${Number(t.payout_round || 0) === v ? " selected" : ""}>${n}</option>`).join("")}</select></label></div>
    <div class="pz-list" id="pz-list">${pcs.map(pzInput).join("")}</div>
    <p class="muted" id="pz-sum">Total : ${Math.round(sum * 100) / 100} % ${Math.abs(sum - 100) > 0.01 ? "(doit faire 100)" : "✓"}</p>
    <p class="muted" id="pz-gains">${gainsLine(poolOf(t, players), pcs, t.payout_mode, Number(t.buy_in), Number(t.payout_round) || 0)}</p>
    <button class="wide" data-a="savepz">Enregistrer le prizepool</button>
    <p class="muted">Pool actuel : ${money(poolOf(t, players))} (buy-in × inscrits + recaves). Une recave coûte le même montant que le buy-in.</p></div>`;
}

/* =====================================================================
   DASHBOARD (joueur + administrateur)
   ===================================================================== */
export function mountDashboard(root, ctx) {
  let S = null, synced = false, lastTick = 0, lastSyncTry = 0;
  let sheetOpen = false, confirming = false, confirmTimer = null, winnerSel = null;

  root.innerHTML = `<section class="dash" id="dash"></section>`;
  const dash = root.querySelector("#dash");
  const sheet = document.createElement("div");
  sheet.className = "sheet";
  sheet.hidden = true;
  document.body.appendChild(sheet);


  const refresh = () => { if (ctx.refresh) ctx.refresh(); };
  async function act(btn, fn, okMsg) {
    if (btn) btn.disabled = true;
    try { await fn(); if (okMsg) toast(okMsg); refresh(); }
    catch (ex) { toast(friendly(ex)); }
    if (btn && btn.isConnected) btn.disabled = false;
  }

  /* ----- horloge : décalage mesuré auprès du serveur ----- */
  const doSync = async () => {
    lastSyncTry = Date.now();
    try { await syncClock(); synced = true; tick(); } catch { /* nouvel essai plus tard */ }
  };
  doSync();
  const onOnline = () => doSync();
  window.addEventListener("online", onOnline);

  const remaining = () => {
    const t = S.tournament;
    if (t.status === "running" && t.level_started_at)
      return t.level_remaining_ms - (serverNow() - parseTs(t.level_started_at));
    return t.level_remaining_ms;
  };

  const breakText = (rem) => {
    const { tournament: t, levels } = S;
    const cur = byLevel(levels, t.current_level);
    if (cur && cur.is_break) return "Pause en cours";
    const nb = levels.find((l) => l.level > t.current_level && l.is_break);
    if (!nb) return "Aucune pause à venir";
    let ms = Math.max(0, rem);
    for (const l of levels) if (l.level > t.current_level && l.level < nb.level) ms += l.duration_min * 60000;
    return `Prochaine pause (${nb.duration_min} min) après le niveau ${playNo(levels, nb.level)} · dans ${fmtTime(ms)}`;
  };

  function tick() {
    if (!S) return;
    const t = S.tournament;
    const rem = remaining();
    const running = t.status === "running";
    const el = dash.querySelector("#d-timer");
    if (el) {
      el.textContent = synced || !running ? fmtTime(rem) : "--:--";
      el.classList.toggle("warn", running && rem >= 60000 && rem < 120000);
      el.classList.toggle("low", running && rem < 60000);
      el.classList.toggle("crit", running && rem < 10000);
    }
    const pg = dash.querySelector("#d-prog");
    if (pg) {
      const lv = byLevel(S.levels, t.current_level), total = lv ? lv.duration_min * 60000 : 0;
      pg.style.setProperty("--p", total > 0 ? Math.min(1, Math.max(0, 1 - rem / total)).toFixed(4) : 0);
    }
    const ck = dash.querySelector("#d-clock");
    if (ck) ck.textContent = new Date(serverNow()).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    const br = dash.querySelector("#d-break");
    if (br) br.textContent = breakText(rem);
    const du = dash.querySelector("#d-elapsed");
    if (du) du.textContent = synced && t.started_at ? fmtElapsed(serverNow() - parseTs(t.started_at)) : "—";
    if (!synced && Date.now() - lastSyncTry > 3000) doSync();
    // Temps écoulé : n'importe quel téléphone peut demander le niveau suivant ; le serveur vérifie réellement l'heure.
    if (running && synced && rem <= 0 && Date.now() - lastTick > 2000) {
      lastTick = Date.now();
      rpc("tick_tournament", { p_tid: ctx.tid }).then(refresh).catch(() => {});
    }
  }
  const releaseAwake = keepAwake(); // écran maintenu allumé pendant le tournoi

  const ticker = setInterval(tick, 250);
  const resync = setInterval(doSync, 60000);

  /* ----- rendu du dashboard ----- */
  function render() {
    const { tournament: t, players, levels } = S;
    const cur = byLevel(levels, t.current_level);
    const isBreak = !!(cur && cur.is_break);
    const paused = t.status === "paused";
    const active = players.filter((p) => p.status === "active").length;
    const rebuys = players.reduce((a, p) => a + p.rebuys, 0);
    const me = players.find((p) => p.user_id === ctx.uid);
    const pending = players.filter((p) => p.status === "active" && p.elimination_requested).length;
    const nextPlay = levels.find((l) => l.level > t.current_level && !l.is_break);
    const next = byLevel(levels, t.current_level + 1);
    const gains = payouts(t, players);
    const prizeHTML = Number(t.buy_in) > 0
      ? `<div class="d-prize"><span class="pp">${ico("coins", 18)}${money(poolOf(t, players))}</span>${gains.slice(0, 4).map((g, i) => `<span>${ordinal(i + 1)} <b>${money(g)}</b></span>`).join("")}${gains.length > 4 ? `<span>+${gains.length - 4}</span>` : ""}</div>`
      : "";

    const shown = isBreak ? nextPlay : cur;
    const hasAnte = !!(shown && Number(shown.ante) > 0);
    const digits = shown ? Math.max(String(shown.small_blind).length, String(shown.big_blind).length, hasAnte ? String(shown.ante).length : 0) : 0;
    const blinds = shown ? `
      <div class="d-blinds ${isBreak ? "dim" : ""} ${hasAnte ? "" : "no-ante"} ${digits <= 3 ? "n3" : digits === 4 ? "n4" : "n5"}">
        <div><small>Petite blinde</small><b>${fmt(shown.small_blind)}</b></div>
        <div><small>Grosse blinde</small><b>${fmt(shown.big_blind)}</b></div>
        ${hasAnte ? `<div><small>Ante</small><b>${fmt(shown.ante)}</b></div>` : ""}
      </div>` : "";

    let nextHTML;
    if (isBreak) nextHTML = nextPlay ? `Reprise au niveau ${playNo(levels, nextPlay.level)}` : "Dernier niveau terminé";
    else if (!next) nextHTML = "Dernier niveau";
    else if (next.is_break) {
      const after = levels.find((l) => l.level > next.level && !l.is_break);
      nextHTML = `Ensuite : pause de ${next.duration_min} min${after ? ` puis <b>${esc(blindsText(after))}</b>` : ""}`;
    } else nextHTML = `Prochain : <b>${esc(blindsText(next))}</b>`;

    // Barre joueur (si l'utilisateur participe : un joueur normal, ou l'admin qui joue aussi)
    let playerBar = "";
    if (me) {
      if (me.status === "eliminated") {
        const mine = standings(players).out.find((o) => o.p.id === me.id);
        playerBar = `<footer class="d-bottom spec"><div class="d-out">${ico("eye", 20)}Spectateur${mine ? ` · ${ordinal(mine.place)}` : ""}${t.rebuys_allowed && !canRebuyFor(t, me) ? " · recaves terminées" : ""}</div>${canRebuyFor(t, me) ? `<button class="d-btn gold" data-a="rebuyme">Recave${Number(t.buy_in) > 0 ? ` · ${money(t.buy_in)}` : ""}</button>` : ""}</footer>`;
      } else
        playerBar = `<footer class="d-bottom duo"><button class="d-clockbtn" data-a="clockpick">${ico("clock", 20)}Clock</button><button class="d-elim" data-a="elim">Je suis éliminé</button></footer>`;
    }
    // Barre administrateur (en plus de la barre joueur si l'admin participe)
    const adminBar = ctx.isAdmin ? `<footer class="d-bottom admin">
        <button class="d-btn" data-a="toggle">${ico(paused ? "play" : "pause", 22)}${paused ? "Reprendre" : "Pause"}</button>
        <button class="d-btn" data-a="next">${ico("next", 22)}Niveau suivant</button>
        <button class="d-btn gold" data-a="manage">${ico("shield", 22)}<span>Gérer${pending ? `<i>${pending}</i>` : ""}</span></button>
      </footer>` : "";
    const bottom = adminBar + playerBar;

    dash.innerHTML = `
      <header class="d-top">
        <div class="d-id">
          <div class="d-name">${esc(t.name)}</div>
          <div class="d-state"><span class="d-status ${paused ? "paused" : "live"}" role="status"><i></i>${paused ? "En pause" : "En cours"}</span><span id="d-clock" class="d-clock"></span></div>
        </div>
        <div class="d-meta">${me && me.status === "active" ? `<button class="d-rank" data-a="stack" aria-label="Mon stack">${ico("stack", 22)}</button>` : ""}<button class="d-rank" data-a="rank" aria-label="Classement et joueurs">${ico("trophy", 22)}</button><button class="d-rank" data-a="ref" aria-label="Jetons et combinaisons">${ico("coins", 22)}</button><button class="d-rank" data-a="settings" aria-label="Paramètres">${ico("sliders", 22)}</button></div>
      </header>
      <div class="d-center ${paused ? "is-paused" : ""}">
        <div class="d-level">${isBreak ? "Pause" : `Niveau ${playNo(levels, t.current_level)}`}</div>
        <div class="d-clockwrap">
          <div class="d-timer" id="d-timer">--:--</div>
          <div class="d-prog" aria-hidden="true"><i id="d-prog"></i></div>
        </div>
        ${blinds}
        <div class="d-next">${nextHTML}</div>
        ${me && me.status === "active" ? `<button class="d-mystack" data-a="stack" aria-label="Mon stack"><small>Mon stack</small><b id="d-mystack">—</b></button>` : ""}
      </div>
      <div class="d-stats">
        <div><b>${active}</b><small>En jeu</small></div>
        <div><b>${players.length - active}</b><small>Éliminés</small></div>
        <div><b class="d-dur" id="d-elapsed">—</b><small>Durée</small></div>
        <div><b>${rebuys}</b><small>Recaves</small></div>
      </div>
      ${prizeHTML}
      <div class="d-break" id="d-break"></div>
      ${bottom}`;
    tick();
  }

  dash.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || !S) return;
    const a = b.dataset.a, t = S.tournament;
    if (a === "toggle") return act(b, () => rpc(t.status === "paused" ? "admin_resume" : "admin_pause", { p_tid: ctx.tid }));
    if (a === "next") { if (confirm("Passer au niveau suivant ?")) act(b, () => rpc("admin_next_level", { p_tid: ctx.tid })); return; }
    if (a === "manage") { sheetOpen = true; sheet.hidden = false; document.body.classList.add("no-scroll"); renderSheet(); return; }
    if (a === "rank") return openOverlay("rank");
    if (a === "settings") return openOverlay("settings");
    if (a === "ref") return openOverlay("ref");
    if (a === "stack") return openStack();
    if (a === "elim") return openOverlay("pick");
    if (a === "clockpick") return openOverlay("clockpick");
    if (a === "rebuyme") {
      if (confirm(`Recaver${Number(t.buy_in) > 0 ? ` pour ${money(t.buy_in)}` : ""} et revenir dans le tournoi ?`))
        act(b, () => rpc("rebuy_me", { p_tid: ctx.tid }), "Bienvenue de retour !");
    }
  });

  /* ----- fenêtre : classement (tous) / choix de l’éliminateur (joueur actif) ----- */
  const ov = document.createElement("div");
  ov.className = "sheet";
  ov.hidden = true;
  document.body.appendChild(ov);
  let ovMode = null;
  let refTab = "chips";
  function openOverlay(mode) { ovMode = mode; ov.hidden = false; document.body.classList.add("no-scroll"); renderOverlay(); }
  function closeOverlay() { ovMode = null; ov.hidden = true; if (!sheetOpen) document.body.classList.remove("no-scroll"); }
  function renderOverlay() {
    if (!S || !ovMode) return;
    const { tournament: t, players } = S;
    const me = players.find((p) => p.user_id === ctx.uid);
    const st = standings(players);
    const gains = payouts(t, players);
    const hasPrize = Number(t.buy_in) > 0;
    const nameOf = (id) => (players.find((p) => p.id === id) || {}).nickname;
    if (ovMode === "pick") {
      if (!me || me.status !== "active") { closeOverlay(); return; }
      const others = st.active.filter((p) => p.id !== me.id);
      ov.innerHTML = `<div class="sh-in"><div class="sh-top"><h2>Qui vous a éliminé ?</h2><button class="sh-close" data-a="close">Annuler</button></div>
        <p class="muted">Touchez le joueur qui vous a éliminé : cela confirme votre élimination.</p>
        ${others.map((p) => `<button class="pick" data-a="pick" data-id="${p.id}">${esc(p.nickname)}</button>`).join("") || `<p class="muted">Aucun autre joueur en jeu.</p>`}</div>`;
      return;
    }
    if (ovMode === "clockpick") {
      if (!me || me.status !== "active") { closeOverlay(); return; }
      const others = st.active.filter((p) => p.id !== me.id);
      ov.innerHTML = `<div class="sh-in"><div class="sh-top"><h2>Appeler le clock</h2><button class="sh-close" data-a="close">Annuler</button></div>
        <p class="muted">${ctx.isAdmin ? "Touchez le joueur : le chrono démarre aussitôt pour tous." : "Touchez le joueur qui prend trop de temps : l’administrateur doit valider avant que le chrono s’affiche."}</p>
        ${others.map((p) => `<button class="pick" data-a="clockgo" data-id="${p.id}">${esc(p.nickname)}</button>`).join("") || `<p class="muted">Aucun autre joueur en jeu.</p>`}</div>`;
      return;
    }
    if (ovMode === "ref") {
      const DEF_CHIPS = [[5, "#e5483c"], [25, "#2fa75b"], [100, "#1d1d22"], [500, "#8a4fd6"], [1000, "#f2c230"], [5000, "#8b5a2b"]];
      const fromDb = Array.isArray(t.chips) ? t.chips.map((c) => [Number(c.v), /^#[0-9a-f]{6}$/i.test(c.c) ? c.c : "#888888"]).filter(([v]) => v > 0) : [];
      const CHIPS = (fromDb.length ? fromDb : DEF_CHIPS).sort((x, y) => x[0] - y[0]);
      const HANDS = [
        ["Quinte flush royale", "A♠ K♠ Q♠ J♠ 10♠", "10 à l’as, même couleur"],
        ["Quinte flush", "9♥ 8♥ 7♥ 6♥ 5♥", "5 cartes qui se suivent, même couleur"],
        ["Carré", "8♠ 8♥ 8♦ 8♣ K♠", "4 cartes de même valeur"],
        ["Full", "K♠ K♥ K♦ 4♣ 4♠", "Un brelan + une paire"],
        ["Couleur", "A♦ J♦ 8♦ 6♦ 3♦", "5 cartes de même couleur"],
        ["Suite", "9♠ 8♥ 7♦ 6♣ 5♠", "5 cartes qui se suivent"],
        ["Brelan", "7♠ 7♥ 7♦ K♣ 2♠", "3 cartes de même valeur"],
        ["Double paire", "J♠ J♦ 4♥ 4♣ A♠", "Deux paires différentes"],
        ["Paire", "10♠ 10♥ A♦ 7♣ 3♠", "2 cartes de même valeur"],
        ["Carte haute", "A♠ J♥ 8♦ 6♣ 3♠", "Aucune combinaison"],
      ];
      const lvl = S.levels.find((l) => l.level >= t.current_level && !l.is_break);
      const sbNow = lvl ? Number(lvl.small_blind) : 0;
      const card = (c) => `<span class="${/[♥♦]/.test(c) ? "rd" : ""}">${c}</span>`;
      const body = refTab === "chips"
        ? `<div class="sh-card"><h3>Valeur des jetons</h3>
            <p class="muted">Stack de départ : ${fmt(t.starting_stack)}. Les jetons plus petits que la petite blinde actuelle (${fmt(sbNow)}) sont grisés : ils sortent du jeu.</p>
            ${CHIPS.map(([v, c]) => `<div class="chip-row${v < sbNow ? " out" : ""}"><i class="chip-dot" style="--c:${c}"></i><b>${fmt(v)}</b>${v < sbNow ? `<small>Retiré</small>` : ""}</div>`).join("")}</div>`
        : `<div class="sh-card"><h3>Combinaisons</h3><p class="muted">De la plus forte à la plus faible.</p>
            ${HANDS.map(([n, ex, d], i) => `<div class="hand-row"><span class="n">${i + 1}</span><div><b>${n}</b><small>${d}</small></div><span class="cards">${ex.split(" ").map(card).join("")}</span></div>`).join("")}</div>`;
      ov.innerHTML = `<div class="sh-in"><div class="sh-top"><h2>Jetons et mains</h2><button class="sh-close" data-a="close">Fermer</button></div>
        <div class="ref-tabs" role="tablist"><button type="button" role="tab" class="${refTab === "chips" ? "on" : ""}" data-a="reftab" data-tab="chips" aria-selected="${refTab === "chips"}">Jetons</button><button type="button" role="tab" class="${refTab === "hands" ? "on" : ""}" data-a="reftab" data-tab="hands" aria-selected="${refTab === "hands"}">Combinaisons</button></div>
        ${body}</div>`;
      return;
    }
    if (ovMode === "settings") {
      const av = me ? avatarOf(me) : null;
      ov.innerHTML = `<div class="sh-in"><div class="sh-top"><h2>Paramètres</h2><button class="sh-close" data-a="close">Fermer</button></div>
        ${me ? `<div class="sh-card"><h3>Avatar</h3><p class="muted">${av ? `Actuel : ${av.e} ${esc(av.n)}` : "Aucun avatar choisi pour le moment."}</p>
          <button class="wide" data-a="avatar">${ico("smile", 18)}${me.avatar ? "Changer d’avatar" : "Choisir mon avatar"}</button></div>` : ""}
        <div class="sh-card"><h3>Thème</h3>${themeButtons()}<p class="muted">Le thème est propre à votre appareil.</p></div>
        <div class="sh-card"><h3>Affichage</h3><label class="switch-row"><input type="checkbox" id="set-awake" ${awakeEnabled() ? "checked" : ""}><span>Écran toujours allumé</span></label>
          <p class="muted">Empêche la mise en veille de l’écran pendant le tournoi. Propre à votre appareil ; peut accélérer la consommation de batterie.</p></div></div>`;
      return;
    }
    const playersCard = `<div class="sh-card"><h3>En jeu (${st.active.length})</h3>
        ${st.active.map((p) => `<div class="rk"><span class="p">${esc(withAv(p))}${p.rebuys ? ` <small>· ${p.rebuys} recave${p.rebuys > 1 ? "s" : ""}</small>` : ""}</span>${p.table_no != null ? `<small class="seatlbl">T${p.table_no} · S${p.seat_no}</small>` : ""}</div>`).join("")}</div>
      <div class="sh-card"><h3>Éliminés</h3>
        ${st.out.map(({ p, place }) => `<div class="rk"><span class="n">${place}</span><span class="p">${esc(withAv(p))}<small>${p.eliminated_by ? ` · par ${esc(nameOf(p.eliminated_by) || "?")}` : ""}</small></span>${hasPrize && place <= gains.length ? `<b class="g">${money(gains[place - 1])}</b>` : ""}</div>`).join("") || `<p class="muted">Aucune élimination pour le moment.</p>`}</div>`;
    const prizeCardHTML = hasPrize ? `<div class="sh-card gold"><h3>Prizepool · ${money(poolOf(t, players))}</h3>
        <p class="muted">${players.length} joueur(s) · ${players.reduce((a, p) => a + p.rebuys, 0)} recave(s) · buy-in ${money(t.buy_in)}</p>
        ${gains.map((g, i) => `<div class="rk"><span class="n">${i + 1}</span><span class="p">${ordinal(i + 1)}</span><b class="g">${money(g)}</b></div>`).join("")}</div>` : "";
    const mySeatHTML = me && me.status === "active" && me.table_no != null ? `<div class="sh-card gold myseat">Votre place : <b>Table ${me.table_no} · Siège ${me.seat_no}</b></div>` : "";
    const planHTML = players.some((p) => p.status === "active" && p.table_no != null)
      ? `<div class="sh-card seats"><h3>Plan de table</h3>${seatTables(players.filter((p) => p.status === "active"), ctx.uid)}</div>` : "";
    // Ordre : joueurs en jeu / éliminés, puis prizepool, puis plan de table
    ov.innerHTML = `<div class="sh-in"><div class="sh-top"><h2>Classement</h2><button class="sh-close" data-a="close">Fermer</button></div>
      ${playersCard}${prizeCardHTML}${mySeatHTML}${planHTML}</div>`;
    return;
  }
  ov.addEventListener("change", (e) => {
    if (e.target.id !== "set-awake") return;
    setAwakeEnabled(e.target.checked);
    releaseAwake.sync();
  });
  ov.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || !S) return;
    if (b.dataset.a === "close") return closeOverlay();
    if (b.dataset.a === "reftab") { refTab = b.dataset.tab; return renderOverlay(); }
    if (b.dataset.a === "avatar") {
      closeOverlay();
      const mine = S.players.find((p) => p.user_id === ctx.uid);
      if (mine) openAvatarPicker({ tid: ctx.tid, players: S.players, me: mine });
      return;
    }
    if (b.dataset.a === "clockgo") {
      closeOverlay();
      const id = b.dataset.id;
      act(b, () => ctx.isAdmin ? rpc("admin_clock_start", { p_tid: ctx.tid, p_target: id }) : rpc("request_clock", { p_tid: ctx.tid, p_target: id }), ctx.isAdmin ? "Clock lancé" : "Demande envoyée à l’admin");
      return;
    }
    if (b.dataset.a === "pick") {
      closeOverlay();
      act(b, () => rpc("eliminate_me", { p_tid: ctx.tid, p_by: b.dataset.id }), "Élimination enregistrée");
    }
  });

  /* ----- annonce plein écran d'une élimination (tous les appareils, quelques secondes) ----- */
  const ann = document.createElement("div");
  ann.className = "elim-ann";
  ann.hidden = true;
  document.body.appendChild(ann);
  const annSeen = new Set(), annQueue = [];
  let annSeeded = false, annTimer = null;
  function showNextAnn() {
    if (annTimer || !annQueue.length) return;
    const { victim, killer } = annQueue.shift();
    ann.innerHTML = `<div class="ea-skull">💀</div><div class="ea-t"><b>${esc(victim)}</b> éliminé(e)${killer ? ` par <b>${esc(killer)}</b>` : ""}</div>`;
    ann.hidden = false;
    annTimer = setTimeout(hideAnn, 4000);
  }
  function hideAnn() {
    clearTimeout(annTimer); annTimer = null; ann.hidden = true;
    setTimeout(showNextAnn, 250);
  }
  ann.addEventListener("click", hideAnn);
  function checkEliminations() {
    const out = S.players.filter((p) => p.status === "eliminated" && p.eliminated_at);
    for (const p of out) {
      const key = p.id + "|" + p.eliminated_at;
      if (annSeen.has(key)) continue;
      annSeen.add(key);
      if (!annSeeded) continue; // premier chargement : on mémorise sans rejouer l'historique
      const k = p.eliminated_by ? S.players.find((x) => x.id === p.eliminated_by) : null;
      annQueue.push({ victim: p.nickname, killer: k ? k.nickname : "" });
    }
    annSeeded = true;
    showNextAnn();
  }

  /* ----- clock : bannière visible par tous, validation par l'admin ----- */
  const ckb = document.createElement("div");
  ckb.className = "clockbar";
  ckb.hidden = true;
  document.body.appendChild(ckb);
  let ckKey = "";
  function renderClock() {
    if (!S) return;
    const t = S.tournament, st = t.clock_status;
    const nm = (id) => (S.players.find((p) => p.id === id) || {}).nickname || "?";
    const live = st === "active" && t.clock_ends_at && parseTs(t.clock_ends_at) > serverNow();
    const req = st === "requested" && ctx.isAdmin;
    const key = live ? "a" + t.clock_target + t.clock_ends_at : req ? "r" + t.clock_target + t.clock_by : "";
    if (!key) { ckb.hidden = true; ckKey = ""; return; }
    if (key !== ckKey) {
      ckKey = key;
      ckb.className = "clockbar" + (live ? " live" : " req");
      ckb.innerHTML = live
        ? `<div class="ck-t">${ico("clock", 22)}CLOCK sur <b>${esc(nm(t.clock_target))}</b></div><div class="ck-n" id="ck-n">--</div>${ctx.isAdmin ? `<button class="ck-b" data-a="ckclear">Arrêter</button>` : ""}`
        : `<div class="ck-t">${ico("clock", 22)}<b>${esc(nm(t.clock_by))}</b> demande le clock sur <b>${esc(nm(t.clock_target))}</b></div><div class="ck-act"><button class="ck-b ok" data-a="ckok">Valider · 30 s</button><button class="ck-b" data-a="ckclear">Refuser</button></div>`;
    }
    ckb.hidden = false;
    const n = ckb.querySelector("#ck-n");
    if (n && live) {
      const left = Math.max(0, Math.ceil((parseTs(t.clock_ends_at) - serverNow()) / 1000));
      n.textContent = left; ckb.classList.toggle("crit", left <= 10);
    }
  }
  ckb.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || !S) return;
    if (b.dataset.a === "ckok") act(b, () => rpc("admin_clock_start", { p_tid: ctx.tid, p_target: null }));
    if (b.dataset.a === "ckclear") act(b, () => rpc("admin_clock_clear", { p_tid: ctx.tid }));
  });
  const ckTick = setInterval(renderClock, 250);

  /* ----- compteur de stack personnel : privé et purement informatif ----- */
  const stk = document.createElement("div");
  stk.className = "sheet";
  stk.hidden = true;
  document.body.appendChild(stk);
  let myChips = null, stackOpen = false, dragging = false, stackLoaded = false;
  // Stack perso affiché en permanence sur le dashboard (jetons / BB actuels)
  function paintMyStack() {
    const el = dash.querySelector("#d-mystack");
    if (!el || !S) return;
    if (myChips === null) { el.textContent = "—"; return; }
    const cur = byLevel(S.levels, S.tournament.current_level);
    const up = S.levels.filter((l) => l.level > S.tournament.current_level && !l.is_break);
    const lv = cur && !cur.is_break ? cur : up[0];
    el.textContent = `${fmt(myChips)}${lv ? ` · ${fmtBB(myChips / lv.big_blind)} BB` : ""}`;
  }
  async function loadMyStack() {
    const me = S && S.players.find((p) => p.user_id === ctx.uid);
    if (!me || stackLoaded) return;
    stackLoaded = true;
    try {
      const { data, error } = await sb.from("player_stacks").select("chips").eq("player_id", me.id).maybeSingle();
      if (error) throw error;
      myChips = data ? Number(data.chips) : null;
    } catch (ex) { stackLoaded = false; }
    paintMyStack();
  }
  const NICE = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 5000];
  const fmtBB = (v) => v.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  // Total des jetons en jeu : borne haute réaliste de la barre à glisser
  const chipCap = () => Number(S.tournament.starting_stack) * (S.players.length + S.players.reduce((a, p) => a + p.rebuys, 0));
  // Blindes « maintenant » (pendant une pause : celles de la reprise) puis niveaux de jeu suivants
  const bbPlan = () => {
    const { tournament: t, levels } = S;
    const cur = byLevel(levels, t.current_level);
    const upcoming = levels.filter((l) => l.level > t.current_level && !l.is_break);
    const playing = !!(cur && !cur.is_break);
    return { now: playing ? cur : upcoming[0] || null, next: playing ? upcoming : upcoming.slice(1) };
  };
  // Met à jour les chiffres sur place (jamais de perte de saisie). `live` = valeur en cours de glissement.
  function refreshStack(live) {
    if (!stackOpen || !S) return;
const big = stk.querySelector("#st-mainline");
    if (!big) return;
    const chips = live !== undefined ? live : myChips;
    const { now, next } = bbPlan();
    const put = (id, txt, cls) => { const el = stk.querySelector(id); el.textContent = txt; if (cls !== undefined) el.className = cls; };
const nowBB = chips !== null && now ? chips / now.big_blind : null;
const nx = next[0];
const nxBB = chips !== null && nx ? chips / nx.big_blind : null;

big.textContent = chips === null
  ? "— jetons / — BB"
  : `${fmt(chips)} jetons / ${nowBB === null ? "—" : fmtBB(nowBB)} BB`;
put("#st-nbb", nxBB === null ? "—" : fmtBB(nxBB), "st-num");
    put("#st-ninfo", nx ? `Niveau ${playNo(S.levels, nx.level)} · ${fmt(nx.small_blind)} / ${fmt(nx.big_blind)}` : "Dernier niveau");
    const d = nowBB !== null && nxBB !== null ? nxBB - nowBB : null;
    put("#st-delta", d === null ? "" : `${d > 0 ? "+" : ""}${fmtBB(d)} BB`, "st-delta" + (d !== null && d < 0 ? " neg" : ""));
   
const rng = stk.querySelector("#st-range");

if (rng) {
  const cap = 10000;
  const step = 10;

  rng.step = step;
  rng.max = 10000;
  stk.querySelector("#st-max").textContent = fmt(10000);

  if (live === undefined && !dragging) {
    rng.value = chips === null ? 0 : chips;
  }
}
} 

async function openStack() {
    const me = S && S.players.find((p) => p.user_id === ctx.uid);
    if (!me) return;
    stackOpen = true;
    stk.hidden = false;
    document.body.classList.add("no-scroll");
    stk.innerHTML = `<div class="sh-in">
      <div class="sh-top"><h2>Mon stack</h2><button class="sh-close" data-a="sclose">Fermer</button></div>
      <div class="sh-card st-main">
      <div class="st-mainline" id="st-mainline">
  — jetons / — BB
</div>

<div class="st-nextline">
  <span>Niveau suivant :</span>
  <b id="st-nbb">—</b> BB
  <small id="st-ninfo"></small>
</div>
        
      <div class="sh-card">
        <div class="st-slide"><input type="range" id="st-range" min="0" max="10000" step="10" value="0" aria-label="Ajuster mon stack">
          <div class="st-scale"><span>0</span><span>Faites glisser pour ajuster</span><span id="st-max"></span></div></div>
        <p class="muted">Compteur personnel : vous seul le voyez. Il n’influence ni les éliminations, ni le classement, ni le nombre de joueurs restants.</p>
      </div></div>`;
    refreshStack();
    try {
      const { data, error } = await sb.from("player_stacks").select("chips").eq("player_id", me.id).maybeSingle();
      if (error) throw error;
      myChips = data ? Number(data.chips) : null;
    } catch (ex) { toast(friendly(ex)); }
    refreshStack(); paintMyStack();
  }
  // Barre à glisser : affichage en direct pendant le glissement, enregistrement au relâchement
  stk.addEventListener("input", (e) => {
    if (e.target.id === "st-range") { dragging = true; refreshStack(Number(e.target.value)); }
  });
  stk.addEventListener("change", async (e) => {
    if (e.target.id !== "st-range") return;
    dragging = false;
    try {
      myChips = Number(await rpc("set_my_stack", { p_tid: ctx.tid, p_chips: Number(e.target.value) }));
    } catch (ex) { toast(friendly(ex)); }
    refreshStack(); paintMyStack();
  });
  stk.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || !S) return;
    const a = b.dataset.a;
    if (a === "sclose") {
      stackOpen = false; stk.hidden = true;
      if (!sheetOpen && !ovMode) document.body.classList.remove("no-scroll");
      return;
    }
  });

  /* ----- panneau administrateur ----- */
  function renderSheet() {
    if (!S) return;
    const { tournament: t, players, levels } = S;
    const rb = canRebuy(t);
    const active = players.filter((p) => p.status === "active");
    const pend = active.filter((p) => p.elimination_requested);
    const rebuyBtn = (p) => (canRebuyFor(t, p) ? `<button data-a="rebuy" data-id="${p.id}">Recave</button>` : "");
    const row = (p) => `<div class="pl ${p.status === "eliminated" ? "out" : ""}">
      <div class="pl-name">${esc(withAv(p))}${p.rebuys ? ` <small>· ${p.rebuys} recave${p.rebuys > 1 ? "s" : ""}</small>` : ""}${p.user_id === ctx.uid ? ` <small>· vous</small>` : ""}${p.status === "eliminated" ? ` <small class="r">éliminé</small>` : ""}</div>
      <div class="pl-act">
        ${p.status === "active" ? `<button data-a="elim" data-id="${p.id}">Éliminer</button>` : `<button data-a="reinstate" data-id="${p.id}">Rétablir</button>`}
        ${rebuyBtn(p)}
        <button class="x" data-a="remove" data-id="${p.id}" aria-label="Retirer ${esc(p.nickname)}">${ico("x", 16)}</button>
      </div></div>`;
    const lvRow = (l) => `<div class="lv" data-lv="${l.level}">
      <span class="lvl">${l.is_break ? ico("coffee", 18) : "N" + playNo(levels, l.level)}</span>
      ${l.is_break ? `<span class="lv-break">Pause</span><span></span><span></span>` : `
        <input inputmode="numeric" data-k="sb" value="${l.small_blind}" aria-label="Petite blinde">
        <input inputmode="numeric" data-k="bb" value="${l.big_blind}" aria-label="Grosse blinde">
        <input inputmode="numeric" data-k="ante" value="${l.ante}" aria-label="Ante">`}
      <input inputmode="numeric" data-k="dur" value="${l.duration_min}" aria-label="Durée en minutes">
      <button data-a="savelv" data-lv="${l.level}">OK</button>
    </div>`;
    const sel = winnerSel && active.some((p) => p.id === winnerSel) ? winnerSel : (active.length === 1 ? active[0].id : "");

    const scroll = sheet.scrollTop;
    sheet.innerHTML = `<div class="sh-in">
      <div class="sh-top"><h2>Administration</h2><button class="sh-close" data-a="close">Fermer</button></div>
      ${pend.length ? `<div class="sh-card gold"><h3>Demandes d’élimination</h3>${pend.map((p) => `<div class="pl">
        <div class="pl-name">${esc(p.nickname)}</div>
        <div class="pl-act"><button class="ok" data-a="elim" data-id="${p.id}">Valider</button>${rebuyBtn(p)}<button data-a="refuse" data-id="${p.id}">Refuser</button></div></div>`).join("")}</div>` : ""}
      <div class="sh-card"><h3>Joueurs (${active.length} en jeu / ${players.length})</h3>
        ${players.map(row).join("") || `<p class="muted">Aucun joueur.</p>`}
        <div class="add"><input id="newp" maxlength="20" placeholder="Ajouter un joueur (pseudo)"><button data-a="addp">Ajouter</button></div>
        ${players.some((p) => p.user_id === ctx.uid) ? "" : `<button class="wide" data-a="joinme">${ico("users", 18)}Participer au tournoi (en gardant l’administration)</button>`}
      </div>
      <div class="sh-card"><h3>Placement aux tables</h3>
        <div class="add"><input id="tbl-size2" inputmode="numeric" value="9" aria-label="Joueurs par table"><button data-a="draw">${ico("dice", 18)}Tirer au sort</button></div>
        <p class="muted">Nombre de joueurs par table. Tire au sort les places des joueurs encore en jeu (remplace le tirage précédent).</p></div>
      ${prizeCard(t, players)}
      <div class="sh-card"><h3>Blindes</h3>
        <div class="lv head"><span></span><span>PB</span><span>GB</span><span>Ante</span><span>Min</span><span></span></div>
        ${levels.filter((l) => l.level >= t.current_level).map(lvRow).join("")}
        <button class="wide" data-a="addlv">${ico("plus", 18)}Ajouter un niveau</button>
        <p class="muted">Les modifications s’appliquent à tous les joueurs immédiatement.</p>
      </div>
      <div class="sh-card danger"><h3>Terminer le tournoi</h3>
        <select id="winner"><option value="">Choisir le vainqueur…</option>${active.map((p) => `<option value="${p.id}" ${p.id === sel ? "selected" : ""}>${esc(p.nickname)}</option>`).join("")}</select>
        <button class="wide red" data-a="finish">Terminer et afficher le classement</button>
      </div>
    </div>`;
    sheet.scrollTop = scroll;
  }

  sheet.addEventListener("change", (e) => { if (e.target.id === "winner") winnerSel = e.target.value; });
  sheet.addEventListener("input", (e) => {
    const el = e.target;
    if (el.id === "pz-n") {
      const raw = parseInt(el.value, 10);
      if (!raw) return;
      sheet.querySelector("#pz-list").innerHTML = defaultSplit(Math.min(20, Math.max(1, raw))).map(pzInput).join("");
    }
    if (el.id === "pz-n" || el.id === "pz-mode" || el.id === "pz-round" || el.dataset.pc !== undefined) {
      const sum = [...sheet.querySelectorAll("[data-pc]")].reduce((a, i) => a + (Number(i.value.replace(",", ".")) || 0), 0);
      sheet.querySelector("#pz-sum").textContent = `Total : ${Math.round(sum * 100) / 100} % ${Math.abs(sum - 100) > 0.01 ? "(doit faire 100)" : "✓"}`;
      const pool = Number(sheet.querySelector("[data-pool]").dataset.pool);
      const pcsNow = [...sheet.querySelectorAll("[data-pc]")].map((i) => Number(i.value.replace(",", ".")) || 0);
      sheet.querySelector("#pz-gains").textContent = gainsLine(pool, pcsNow, sheet.querySelector("#pz-mode").value, Number(sheet.querySelector("#pz-buyin").value.replace(",", ".")) || 0, Number(sheet.querySelector("#pz-round").value));
    }
  });
  sheet.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || !S) return;
    const a = b.dataset.a, id = b.dataset.id;
    const pl = S.players.find((p) => p.id === id);
    if (a === "close") { sheetOpen = false; sheet.hidden = true; document.body.classList.remove("no-scroll"); return; }
    if (a === "elim") return act(b, () => rpc("admin_eliminate", { p_player_id: id }));
    if (a === "rebuy") return act(b, () => rpc("admin_rebuy", { p_player_id: id }), "Recave enregistrée");
    if (a === "refuse") return act(b, () => rpc("admin_clear_request", { p_player_id: id }));
    if (a === "draw") {
      const size = Number(sheet.querySelector("#tbl-size2").value);
      if (!Number.isInteger(size) || size < 2 || size > 12) return toast("Joueurs par table : entre 2 et 12.");
      if (confirm("Tirer au sort les places des joueurs encore en jeu ?")) act(b, () => rpc("admin_draw_seats", { p_tid: ctx.tid, p_table_size: size }), "Places tirées au sort !");
      return;
    }
    if (a === "reinstate") {
      if (confirm(`Rétablir ${pl ? pl.nickname : "ce joueur"} dans le tournoi (sans recave) ?`)) act(b, () => rpc("admin_reinstate", { p_player_id: id }));
      return;
    }
    if (a === "savepz") {
      const buyIn = Number(sheet.querySelector("#pz-buyin").value.replace(",", "."));
      const pcs = [...sheet.querySelectorAll("[data-pc]")].map((i) => Number(i.value.replace(",", ".")));
      if (!Number.isFinite(buyIn) || buyIn < 0) return toast("Buy-in invalide.");
      if (pcs.some((x) => !(x > 0))) return toast("Chaque pourcentage doit être positif.");
      const sum = pcs.reduce((a, x) => a + x, 0);
      if (Math.abs(sum - 100) > 0.01) return toast(`La répartition doit faire 100 % (actuellement ${Math.round(sum * 100) / 100} %).`);
      return act(b, async () => {
        await rpc("admin_set_prize", { p_tid: ctx.tid, p_buy_in: buyIn, p_percents: pcs });
        await rpc("admin_set_prize_options", { p_tid: ctx.tid, p_mode: sheet.querySelector("#pz-mode").value, p_round: Number(sheet.querySelector("#pz-round").value) });
      }, "Prizepool enregistré");
    }
    if (a === "remove") {
      if (confirm(`Retirer ${pl ? pl.nickname : "ce joueur"} du tournoi ?`)) act(b, () => rpc("admin_remove_player", { p_player_id: id }));
      return;
    }
    if (a === "joinme") {
      const nick = (prompt("Votre pseudo de joueur (2 à 20 caractères) :") || "").trim();
      if (!nick) return;
      if (nick.length < 2 || nick.length > 20) return toast("Le pseudo doit contenir de 2 à 20 caractères.");
      return act(b, () => rpc("join_tournament", { p_code: ctx.code, p_nickname: nick }), "Vous participez au tournoi !");
    }
    if (a === "addp") {
      const inp = sheet.querySelector("#newp"), v = inp.value.trim();
      if (v.length < 2) return toast("Pseudo trop court (2 caractères minimum).");
      await act(b, () => rpc("admin_add_player", { p_tid: ctx.tid, p_nickname: v }), "Joueur ajouté");
      inp.value = "";
      return;
    }
    if (a === "savelv") {
      const lv = Number(b.dataset.lv), l = byLevel(S.levels, lv), rowEl = b.closest(".lv");
      const g = (k) => { const el = rowEl.querySelector(`[data-k="${k}"]`); return el ? Number(el.value) : null; };
      const dur = g("dur");
      if (!Number.isInteger(dur) || dur <= 0) return toast("Durée invalide.");
      let sb = null, bb = null, ante = 0;
      if (!l.is_break) {
        sb = g("sb"); bb = g("bb"); ante = g("ante") || 0;
        if (!Number.isInteger(sb) || sb <= 0 || !Number.isInteger(bb) || bb < sb || !Number.isInteger(ante) || ante < 0)
          return toast("Blindes invalides : grosse blinde ≥ petite blinde, ante ≥ 0.");
      }
      return act(b, () => rpc("admin_upsert_level", {
        p_tid: ctx.tid, p_level: lv, p_is_break: l.is_break, p_small_blind: sb, p_big_blind: bb, p_ante: ante, p_duration_min: dur,
      }), "Niveau enregistré");
    }
    if (a === "addlv") {
      const last = [...S.levels].reverse().find((l) => !l.is_break);
      if (!last) return;
      const max = Math.max(...S.levels.map((l) => l.level));
      return act(b, () => rpc("admin_upsert_level", {
        p_tid: ctx.tid, p_level: max + 1, p_is_break: false,
        p_small_blind: last.small_blind * 2, p_big_blind: last.big_blind * 2, p_ante: last.ante * 2, p_duration_min: last.duration_min,
      }), "Niveau ajouté");
    }
    if (a === "finish") {
      const w = sheet.querySelector("#winner").value;
      if (!w) return toast("Choisissez le vainqueur.");
      if (!confirm("Terminer le tournoi ? Cette action est définitive.")) return;
      sheetOpen = false; sheet.hidden = true; document.body.classList.remove("no-scroll");
      return act(b, () => rpc("admin_finish", { p_tid: ctx.tid, p_winner: w }));
    }
  });

  return {
    update(state) {
      S = state;
      render();
      const ae = document.activeElement;
      const editing = sheet.contains(ae) && /^(INPUT|SELECT)$/.test(ae.tagName);
      if (sheetOpen && !editing) renderSheet();
      if (ovMode) renderOverlay();
      refreshStack();
      ckKey = ""; renderClock();
      checkEliminations();
      loadMyStack();
      paintMyStack();
    },
    destroy() {
      clearInterval(ticker); clearInterval(resync); clearInterval(ckTick); clearTimeout(confirmTimer); releaseAwake();
      window.removeEventListener("online", onOnline);
      document.body.classList.remove("no-scroll");
      ckb.remove(); ann.remove(); clearTimeout(annTimer);
      sheet.remove();
      ov.remove();
      stk.remove();
      root.innerHTML = "";
    },
  };
}

/* =====================================================================
   ÉCRAN FINAL
   ===================================================================== */
/* Trophées : calculés à partir des données enregistrées (journal des éliminations + classement final) */
function computeTrophies(players, events, t) {
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const hasPrize = Number(t.buy_in) > 0;
  const paid = hasPrize ? (t.payout_mode === "winner_refund" ? 2 : (t.payout_percents || []).length) : 3;
  const out = [];
  const add = (e, name, desc, ids) => {
    const list = [...new Set(ids)].filter((id) => byId[id]);
    if (list.length) out.push({ e, name, desc, ids: list });
  };
  add("🏆", "Vainqueur", "A remporté le tournoi", t.winner_player_id ? [t.winner_player_id] : []);
  if (events.length) {
    const kills = {};
    events.forEach((ev) => { if (ev.killer_id) kills[ev.killer_id] = (kills[ev.killer_id] || 0) + 1; });
    const maxK = Math.max(0, ...Object.values(kills));
    if (maxK >= 2) add("🔪", "Mobutu", `${maxK} éliminations`, Object.keys(kills).filter((id) => kills[id] === maxK));
    const first = events[0];
    if (first.killer_id) add("🩸", "Premier sang", "A fait la première élimination", [first.killer_id]);
    add("⚡", "La Victime", "Première victime du tournoi", [first.victim_id]);
    const avenged = [];
    events.forEach((ev, i) => {
      if (ev.killer_id && events.slice(0, i).some((e0) => e0.killer_id === ev.victim_id && e0.victim_id === ev.killer_id)) avenged.push(ev.killer_id);
    });
    add("😈", "Vengeance", "A éliminé celui qui l’avait éliminé", avenged);
    // Journal fiable seulement si au moins une élimination a un killer renseigné
    if (t.winner_player_id && events.some((ev) => ev.killer_id) && !kills[t.winner_player_id])
      add("🤫", "L’Assassin silencieux", "A gagné sans aucune élimination", [t.winner_player_id]);
  }
  if (players.some((p) => p.final_rank != null)) {
    add("🧟", "Le Revenant", "Recavé, puis dans les places payées", players.filter((p) => p.rebuys > 0 && p.final_rank <= paid).map((p) => p.id));
    const maxR = Math.max(0, ...players.map((p) => p.rebuys));
    if (maxR >= 1) add("💸", "Le Banquier", `${maxR} recave${maxR > 1 ? "s" : ""}`, players.filter((p) => p.rebuys === maxR).map((p) => p.id));
    if (hasPrize) add("🫧", "Roi de la bulle", "Éliminé juste avant les places payées", players.filter((p) => p.final_rank === paid + 1).map((p) => p.id));
  }
  return out;
}

export function renderFinal(root, { tournament: t, players, levels }, _ctx, events = []) {
  const saved = players.some((p) => p.final_rank != null); // anciens tournois : repli sur l'ordre des éliminations
  const winner = players.find((p) => p.id === t.winner_player_id);
  const sorted = saved
    ? [...players].sort((a, b) => (a.final_rank ?? 999) - (b.final_rank ?? 999))
    : [...players].sort((a, b) => (a === winner ? -1 : b === winner ? 1 : parseTs(b.eliminated_at) - parseTs(a.eliminated_at)));
  const hasPrize = Number(t.buy_in) > 0;
  const pool = t.final_pool != null ? Number(t.final_pool) : poolOf(t, players);
  const rebuys = players.reduce((a, p) => a + p.rebuys, 0);
  const legacy = hasPrize ? payouts(t, players) : [];
  const custom = t.payout_mode === "winner_refund" || Number(t.payout_round) > 0; // le serveur ne connaît pas ces options : on recalcule
  const prizeOf = (p, i) => (saved && !custom ? Number(p.prize_amount || 0) : legacy[i] || 0);
  const placeOf = (p, i) => (saved && p.final_rank != null ? p.final_rank : i + 1);
  const lvlOf = (p) => (p.eliminated_level ? `niveau ${playNo(levels, p.eliminated_level) || 1}` : "");
  const hhmm = (s2) => new Date(parseTs(s2)).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const byId = Object.fromEntries(players.map((p) => [p.id, p]));
  const nameOf = (id) => (byId[id] ? withAv(byId[id]) : "?");
  const rb = (p) => (p.rebuys ? `${p.rebuys} recave${p.rebuys > 1 ? "s" : ""}` : "");
  const history = players.filter((p) => p.eliminated_at && p.id !== t.winner_player_id)
    .sort((a, b) => parseTs(a.eliminated_at) - parseTs(b.eliminated_at));
  const podium = hasPrize
    ? (t.payout_percents || []).map((pc, i) => (sorted[i] ? { place: i + 1, p: sorted[i], pc, amount: prizeOf(sorted[i], i) } : null)).filter(Boolean)
    : [];
  const winGain = winner ? prizeOf(winner, 0) : 0;
  const when = t.finished_at ? new Date(parseTs(t.finished_at)).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "";
  const trophies = computeTrophies(players, events || [], t);
  const troOf = {};
  trophies.forEach((tr) => tr.ids.forEach((id) => { troOf[id] = (troOf[id] || "") + tr.e; }));

  const tableRows = sorted.map((p, i) => `<li class="${i === 0 ? "first" : ""}"><span class="n">${placeOf(p, i)}</span><span class="p">${esc(withAv(p))}</span>${hasPrize ? `<b class="g">${prizeOf(p, i) > 0 ? money(prizeOf(p, i)) : "—"}</b>` : ""}</li>`).join("");
  const trophyGrid = trophies.map((tr) => `<div class="tg-card"><span class="tg-e">${tr.e}</span><b>${esc(tr.name)}</b><small>${esc(tr.desc)}</small><span class="tg-w">${tr.ids.map((id) => esc(nameOf(id))).join(", ")}</span></div>`).join("");
  const elimList = history.map((p) => `<li><span class="p">${esc(withAv(p))}<small class="d">${p.eliminated_by ? `éliminé par ${esc(nameOf(p.eliminated_by))}` : "éliminé"}</small></span><span class="d">${esc(lvlOf(p))}${lvlOf(p) ? " · " : ""}${hhmm(p.eliminated_at)}</span></li>`).join("");

  root.innerHTML = `<section class="final">
    <div class="f-trophy" aria-hidden="true">${ico("trophy", 44)}</div>
    <div class="f-label">Félicitations</div>
    <div class="f-winner">${winner ? esc(withAv(winner)) : "—"}</div>
    ${ornament()}
    <div class="f-card"><h3>Classement${hasPrize ? " et gains" : ""}</h3><ol class="f-rank">${tableRows}</ol></div>
    ${trophies.length ? `<div class="f-card"><h3>Trophées</h3><div class="tg-grid">${trophyGrid}</div></div>` : ""}
    <div class="f-card"><h3>Éliminations</h3><ol class="f-hist">${elimList || `<li class="d">Aucune élimination enregistrée.</li>`}</ol></div>
    <a class="btn big" href="#/">Retour à l’accueil</a>
  </section>`;
}
