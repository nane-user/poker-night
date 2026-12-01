import { rpc, friendly, syncClock, serverNow, parseTs } from "./api.js";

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

/* Les pauses sont des "niveaux" côté base : on numérote uniquement les niveaux de jeu */
const playNo = (levels, lvl) => levels.filter((l) => !l.is_break && l.level <= lvl).length;
const byLevel = (levels, n) => levels.find((l) => l.level === n);
const canRebuy = (t) => t.rebuys_allowed && (t.rebuy_until_level == null || t.current_level <= t.rebuy_until_level);
const blindsText = (l) => `${fmt(l.small_blind)} / ${fmt(l.big_blind)}${l.ante ? ` · ante ${fmt(l.ante)}` : ""}`;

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
    if (cur && cur.is_break) return "☕ Pause en cours";
    const nb = levels.find((l) => l.level > t.current_level && l.is_break);
    if (!nb) return "Aucune pause à venir";
    let ms = Math.max(0, rem);
    for (const l of levels) if (l.level > t.current_level && l.level < nb.level) ms += l.duration_min * 60000;
    return `☕ Prochaine pause (${nb.duration_min} min) après le niveau ${playNo(levels, nb.level)} · dans ${fmtTime(ms)}`;
  };

  function tick() {
    if (!S) return;
    const t = S.tournament;
    const rem = remaining();
    const running = t.status === "running";
    const el = dash.querySelector("#d-timer");
    if (el) {
      el.textContent = synced || !running ? fmtTime(rem) : "--:--";
      el.classList.toggle("low", running && rem < 60000);
    }
    const ck = dash.querySelector("#d-clock");
    if (ck) ck.textContent = new Date(serverNow()).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    const br = dash.querySelector("#d-break");
    if (br) br.textContent = breakText(rem);
    if (!synced && Date.now() - lastSyncTry > 3000) doSync();
    // Temps écoulé : n'importe quel téléphone peut demander le niveau suivant ; le serveur vérifie réellement l'heure.
    if (running && synced && rem <= 0 && Date.now() - lastTick > 2000) {
      lastTick = Date.now();
      rpc("tick_tournament", { p_tid: ctx.tid }).then(refresh).catch(() => {});
    }
  }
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

    const shown = isBreak ? nextPlay : cur;
    const blinds = shown ? `
      <div class="d-blinds ${isBreak ? "dim" : ""}">
        <div><small>PETITE BLINDE</small><b>${fmt(shown.small_blind)}</b></div>
        <div><small>GROSSE BLINDE</small><b>${fmt(shown.big_blind)}</b></div>
        <div><small>ANTE</small><b>${shown.ante ? fmt(shown.ante) : "—"}</b></div>
      </div>` : "";

    let nextHTML;
    if (isBreak) nextHTML = nextPlay ? `Reprise au niveau ${playNo(levels, nextPlay.level)}` : "Dernier niveau terminé";
    else if (!next) nextHTML = "Dernier niveau";
    else if (next.is_break) {
      const after = levels.find((l) => l.level > next.level && !l.is_break);
      nextHTML = `☕ Ensuite : pause de ${next.duration_min} min${after ? ` puis <b>${esc(blindsText(after))}</b>` : ""}`;
    } else nextHTML = `Prochain : <b>${esc(blindsText(next))}</b>`;

    let bottom = "";
    if (ctx.isAdmin) {
      bottom = `<footer class="d-bottom admin">
        <button class="d-btn" data-a="toggle">${paused ? "▶ Reprendre" : "⏸ Pause"}</button>
        <button class="d-btn" data-a="next">⏭ Niveau suivant</button>
        <button class="d-btn gold" data-a="manage">⚙ Gérer${pending ? ` <i>${pending}</i>` : ""}</button>
      </footer>`;
    } else if (me) {
      if (me.status === "eliminated")
        bottom = `<footer class="d-bottom"><div class="d-out">Vous êtes éliminé${canRebuy(t) ? " · recave possible auprès de l’organisateur" : ""}</div></footer>`;
      else if (me.elimination_requested)
        bottom = `<footer class="d-bottom"><div class="d-wait">Demande envoyée à l’organisateur… <button class="d-link" data-a="cancel">Annuler</button></div></footer>`;
      else
        bottom = `<footer class="d-bottom"><button class="d-elim ${confirming ? "confirm" : ""}" data-a="elim">${confirming ? "CONFIRMER ? APPUYEZ ENCORE" : "JE SUIS ÉLIMINÉ"}</button></footer>`;
    }

    dash.innerHTML = `
      <header class="d-top">
        <div class="d-name">${esc(t.name)}</div>
        <div class="d-meta"><span class="d-status ${paused ? "paused" : "live"}">${paused ? "EN PAUSE" : "EN COURS"}</span><span id="d-clock" class="d-clock"></span></div>
      </header>
      <div class="d-center ${paused ? "is-paused" : ""}">
        <div class="d-timer" id="d-timer">--:--</div>
        <div class="d-level">${isBreak ? "☕ PAUSE" : `NIVEAU ${playNo(levels, t.current_level)}`}</div>
        ${blinds}
        <div class="d-next">${nextHTML}</div>
      </div>
      <div class="d-stats">
        <div><b>${active}</b><small>EN JEU</small></div>
        <div><b>${players.length - active}</b><small>ÉLIMINÉS</small></div>
        <div><b>${players.length}</b><small>TOTAL</small></div>
        <div><b>${rebuys}</b><small>RECAVES</small></div>
      </div>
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
    if (a === "cancel") return act(b, () => rpc("set_elimination_request", { p_tid: ctx.tid, p_requested: false }));
    if (a === "elim") {
      if (!confirming) {
        confirming = true; render();
        clearTimeout(confirmTimer);
        confirmTimer = setTimeout(() => { confirming = false; if (S) render(); }, 4000);
      } else {
        confirming = false; clearTimeout(confirmTimer);
        act(b, () => rpc("set_elimination_request", { p_tid: ctx.tid, p_requested: true }), "Demande envoyée");
      }
    }
  });

  /* ----- panneau administrateur ----- */
  function renderSheet() {
    if (!S) return;
    const { tournament: t, players, levels } = S;
    const rb = canRebuy(t);
    const active = players.filter((p) => p.status === "active");
    const pend = active.filter((p) => p.elimination_requested);
    const rebuyBtn = (p) => (rb ? `<button data-a="rebuy" data-id="${p.id}">Recave</button>` : "");
    const row = (p) => `<div class="pl ${p.status === "eliminated" ? "out" : ""}">
      <div class="pl-name">${esc(p.nickname)}${p.rebuys ? ` <small>· ${p.rebuys} recave${p.rebuys > 1 ? "s" : ""}</small>` : ""}${p.status === "eliminated" ? ` <small class="r">éliminé</small>` : ""}</div>
      <div class="pl-act">
        ${p.status === "active" ? `<button data-a="elim" data-id="${p.id}">Éliminer</button>` : ""}
        ${rebuyBtn(p)}
        <button class="x" data-a="remove" data-id="${p.id}" aria-label="Retirer ${esc(p.nickname)}">✕</button>
      </div></div>`;
    const lvRow = (l) => `<div class="lv" data-lv="${l.level}">
      <span class="lvl">${l.is_break ? "☕" : "N" + playNo(levels, l.level)}</span>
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
      </div>
      <div class="sh-card"><h3>Blindes</h3>
        <div class="lv head"><span></span><span>PB</span><span>GB</span><span>Ante</span><span>Min</span><span></span></div>
        ${levels.filter((l) => l.level >= t.current_level).map(lvRow).join("")}
        <button class="wide" data-a="addlv">+ Ajouter un niveau</button>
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
  sheet.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-a]");
    if (!b || !S) return;
    const a = b.dataset.a, id = b.dataset.id;
    const pl = S.players.find((p) => p.id === id);
    if (a === "close") { sheetOpen = false; sheet.hidden = true; document.body.classList.remove("no-scroll"); return; }
    if (a === "elim") return act(b, () => rpc("admin_eliminate", { p_player_id: id }));
    if (a === "rebuy") return act(b, () => rpc("admin_rebuy", { p_player_id: id }), "Recave enregistrée");
    if (a === "refuse") return act(b, () => rpc("admin_clear_request", { p_player_id: id }));
    if (a === "remove") {
      if (confirm(`Retirer ${pl ? pl.nickname : "ce joueur"} du tournoi ?`)) act(b, () => rpc("admin_remove_player", { p_player_id: id }));
      return;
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
    },
    destroy() {
      clearInterval(ticker); clearInterval(resync); clearTimeout(confirmTimer);
      window.removeEventListener("online", onOnline);
      document.body.classList.remove("no-scroll");
      sheet.remove();
      root.innerHTML = "";
    },
  };
}

/* =====================================================================
   ÉCRAN FINAL
   ===================================================================== */
export function renderFinal(root, { tournament: t, players, levels }) {
  const winner = players.find((p) => p.id === t.winner_player_id);
  const lvlOf = (p) => (p.eliminated_level ? `niveau ${playNo(levels, p.eliminated_level) || 1}` : "");
  const ranking = [...players].filter((p) => p.id !== t.winner_player_id)
    .sort((a, b) => parseTs(b.eliminated_at) - parseTs(a.eliminated_at));
  const history = players.filter((p) => p.eliminated_at && p.id !== t.winner_player_id)
    .sort((a, b) => parseTs(a.eliminated_at) - parseTs(b.eliminated_at));
  const hhmm = (s) => new Date(parseTs(s)).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const rb = (p) => (p.rebuys ? ` · ${p.rebuys} recave${p.rebuys > 1 ? "s" : ""}` : "");

  root.innerHTML = `<section class="final">
    <div class="f-trophy">🏆</div>
    <div class="f-label">VAINQUEUR</div>
    <div class="f-winner">${winner ? esc(winner.nickname) : "—"}</div>
    <div class="f-sub">${esc(t.name)}</div>
    <div class="f-card"><h3>Classement</h3><ol class="f-rank">
      ${winner ? `<li class="first"><span class="n">1</span><span class="p">${esc(winner.nickname)}</span><span class="d">${rb(winner).replace(" · ", "")}</span></li>` : ""}
      ${ranking.map((p, i) => `<li><span class="n">${i + 2}</span><span class="p">${esc(p.nickname)}</span><span class="d">${esc((lvlOf(p) + rb(p)).replace(/^ · /, ""))}</span></li>`).join("")}
    </ol></div>
    <div class="f-card"><h3>Ordre des éliminations</h3><ol class="f-hist">
      ${history.map((p) => `<li><span class="p">${esc(p.nickname)}</span><span class="d">${esc(lvlOf(p))} · ${hhmm(p.eliminated_at)}</span></li>`).join("") || `<li class="d">Aucune élimination enregistrée.</li>`}
    </ol></div>
    <a class="btn big" href="#/">Retour à l’accueil</a>
  </section>`;
}
