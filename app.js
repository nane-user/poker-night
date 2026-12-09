import {
  CONFIG_OK, sb, rpc, ensureSession, friendly, watchTournament,
  saveEntry, getEntry, getLast, setLast, syncClock, serverNow, parseTs,
} from "./api.js";
import { mountDashboard, renderFinal, seatTables } from "./dashboard.js";
import { openDealerWheel } from "./wheel.js";
import { qrSvg } from "./qr.js";
import { openAvatarPicker, refreshAvatarPicker } from "./avatar-picker.js";
import { avatarOf, avEmoji } from "./avatars.js";
import { ico, chipMark, ornament } from "./icons.js";

const app = document.getElementById("app");
const $ = (s) => app.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Number(n).toLocaleString("fr-FR");

let stopWatch = null;
let reloadCurrent = null;
let tableSize = 9;
let curState = null, curCtx = null;
const avatarPrompted = new Set();
let routeId = 0;

/* ---------- utilitaires UI ---------- */
let toastTimer;
function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2600);
}
const setConn = (ok) => { document.getElementById("conn").hidden = ok; };
const spinner = () => `<section class="screen"><div class="spinner" role="status" aria-label="Chargement"></div></section>`;

async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = document.createElement("textarea");
    t.value = text; document.body.appendChild(t); t.select();
    document.execCommand("copy"); t.remove();
  }
}
const joinLink = (code) => `${location.origin}${location.pathname}#/join/${code}`;

document.addEventListener("input", (e) => { if (e.target.id === "tbl-size") tableSize = e.target.value; });
document.addEventListener("click", async (e) => {
  const c = e.target.closest("[data-copy]");
  if (c) { await copy(c.dataset.copy); toast("Copié !"); return; }
  const aj = e.target.closest("[data-adminjoin]");
  if (aj && curCtx) {
    const nick = (prompt("Votre pseudo de joueur (2 à 20 caractères) :") || "").trim();
    if (!nick) return;
    if (nick.length < 2 || nick.length > 20) { toast("Le pseudo doit contenir de 2 à 20 caractères."); return; }
    aj.disabled = true;
    try {
      await rpc("join_tournament", { p_code: curCtx.code, p_nickname: nick });
      toast("Vous participez au tournoi !");
      if (reloadCurrent) reloadCurrent();
    } catch (ex) { toast(friendly(ex)); }
    aj.disabled = false;
    return;
  }
  const qr = e.target.closest("[data-qr]");
  if (qr) { showQr(qr.dataset.qr, qr.dataset.qrcode); return; }
  const dr = e.target.closest("[data-draw]");
  if (dr) {
    const size = Number(String(tableSize).trim());
    if (!Number.isInteger(size) || size < 2 || size > 12) { toast("Joueurs par table : entre 2 et 12."); return; }
    if (dr.dataset.has === "1" && !confirm("Refaire le tirage ? Les places actuelles seront remplacées.")) return;
    dr.disabled = true;
    try {
      await rpc("admin_draw_seats", { p_tid: dr.dataset.draw, p_table_size: size });
      toast("Places tirées au sort !");
      if (reloadCurrent) reloadCurrent();
    } catch (ex) { toast(friendly(ex)); }
    dr.disabled = false;
    return;
  }
const st = e.target.closest("[data-start]");
if (st) {
  st.disabled = true;

  try {
    await rpc("admin_start", { p_tid: st.dataset.start });
    toast("Tournoi démarré !");
  } catch (ex) {
    toast(friendly(ex));
    st.disabled = false;
  }

  return;
}
  const s = e.target.closest("[data-share]");
  if (s) {
    const url = s.dataset.share;
    if (navigator.share) {
      try { await navigator.share({ title: "Poker Night", text: "Rejoins mon tournoi de poker !", url }); return; }
      catch (err) { if (err.name === "AbortError") return; }
    }
    await copy(url); toast("Lien copié !");
  }
});

/* ---------- routeur ---------- */
async function route() {
  routeId++;
  if (stopWatch) { stopWatch(); stopWatch = null; }
  setConn(true);
  window.scrollTo(0, 0);
  const [, page = "", arg = ""] = location.hash.split("/");
  const code = decodeURIComponent(arg).toUpperCase();

  if (!CONFIG_OK) return viewSetup();
  if (page === "create") return viewCreate();
  if (page === "created") return viewCreated(code);
  if (page === "join") return viewJoin(code);
  if (page === "t") return viewLobby(code);
  return viewHome();
}

/* ---------- configuration manquante ---------- */
function viewSetup() {
  app.innerHTML = `<section class="screen center"><div class="card">
    <h1>Configuration requise</h1>
    <p class="sub">Renseignez l’URL et la clé anon de votre projet Supabase dans <b>js/config.js</b>, puis redéployez.</p>
  </div></section>`;
}

/* ---------- accueil ---------- */
function viewHome() {
  const last = getLast();
  app.innerHTML = `<section class="screen center home">
    <div class="hero">
      ${chipMark(104)}
      <h1 class="brand">Poker <em>Night</em></h1>
      <p class="tagline">Gérez votre tournoi en temps réel, du premier jeton au dernier.</p>
      ${ornament()}
    </div>
    <div class="actions">
      <a class="btn primary big" href="#/create">Créer un tournoi</a>
      <a class="btn big" href="#/join">Rejoindre un tournoi</a>
    </div>
    ${last ? `<a class="resume" href="#/t/${esc(last)}"><div><span>Reprendre le tournoi</span><b>${esc(last)}</b></div>${ico("chevron-right", 20)}</a>` : ""}
    <div class="perks">
      <div>${ico("clock", 24)}Blindes et minuteur en direct</div>
      <div>${ico("table", 24)}Tirage et plan de table</div>
      <div>${ico("trophy", 24)}Classement et gains</div>
    </div>
  </section>`;
}

/* ---------- création ---------- */
const DEFAULT_ROWS = [[10, 20], [20, 40], [30, 60], [40, 80], [50, 100], [75, 150], [100, 200],
  [150, 300], [200, 400], [300, 600], [400, 800], [600, 1200], [800, 1600]];

const DEFAULT_CHIPS = [[5, "#e5483c"], [25, "#2fa75b"], [100, "#1d1d22"], [500, "#8a4fd6"], [1000, "#f2c230"], [5000, "#8b5a2b"]];

function viewCreate() {
  let rows = DEFAULT_ROWS.map(([s, b]) => ({ sb: s, bb: b, ante: 0 }));
  let chips = DEFAULT_CHIPS.map(([v, c]) => ({ v, c }));
  app.innerHTML = `<section class="screen">
    <header class="top"><a class="back" href="#/" aria-label="Retour">${ico("chevron-left", 22)}</a><h1>Nouveau tournoi</h1></header>
    <form id="f" class="stack" novalidate>
      <div class="card form-card">
        <h2>Le tournoi</h2>
        <label class="field"><span>Nom du tournoi</span>
          <input id="name" maxlength="60" autocomplete="off" placeholder="Ex. : Poker du vendredi"></label>
        <div class="grid2">
          <label class="field"><span>Joueurs maximum</span><input id="max" inputmode="numeric" value="10"></label>
          <label class="field"><span>Stack initial</span><input id="stack" inputmode="numeric" value="1600"></label>
        </div>
        <label class="field"><span>Durée d’un niveau (minutes)</span><input id="dur" inputmode="numeric" value="15"></label>
        <label class="field"><span>Buy-in par joueur (€)</span><input id="buyin" inputmode="decimal" value="0"></label>
        <p class="hint">Mettez 0 s’il n’y a pas de prizepool.</p>
      </div>
      <div class="card form-card" id="pzBox" hidden>
        <h2>Répartition des gains</h2>
        <label class="field"><span>Mode de répartition</span><select id="pzMode"><option value="percent">Pourcentages</option><option value="winner_refund">Le 1er gagne tout, le 2e est remboursé</option></select></label>
        <label class="field"><span>Arrondir les gains à</span><select id="pzRound"><option value="0">Aucun arrondi</option><option value="1">1 €</option><option value="5">5 €</option><option value="10">10 €</option></select></label>
        <p class="hint" id="pzRef" hidden>Le 2e récupère son buy-in, le 1er remporte tout le reste du prizepool.</p>
        <div class="stack" id="pcBox"><div class="grid3">
          <label class="field"><span>1er (%)</span><input id="pc1" inputmode="decimal" value="50"></label>
          <label class="field"><span>2e (%)</span><input id="pc2" inputmode="decimal" value="30"></label>
          <label class="field"><span>3e (%)</span><input id="pc3" inputmode="decimal" value="20"></label>
        </div>
        <p class="hint" id="pzHint">Total : 100 % ✓</p>
        <p class="hint">Mettez 0 au 3e (ou aux 2e et 3e) pour ne payer que 2 places (ou 1). Modifiable ensuite dans « Gérer ».</p></div>
      </div>

      <div class="card form-card">
        <h2>Structure des blindes</h2>
        <div id="rows"></div>
        <button type="button" class="btn small" id="addRow">${ico("plus", 18)}Ajouter un niveau</button>
        <p class="hint">Les antes sont à 0 par défaut : saisissez-les si vous en utilisez.</p>
      </div>

      <div class="card form-card">
        <h2>Jetons</h2>
        <div id="chips"></div>
        <button type="button" class="btn small" id="addChip">${ico("plus", 18)}Ajouter un jeton</button>
        <p class="hint">Coupures et couleurs de vos jetons : elles s’affichent dans l’onglet « Jetons » du tournoi.</p>
      </div>

      <div class="card form-card">
        <h2>Pauses</h2>
        <div class="grid2">
          <label class="field"><span>Pause tous les N niveaux</span><input id="brkEvery" inputmode="numeric" value="4"></label>
          <label class="field"><span>Durée de la pause (min)</span><input id="brkDur" inputmode="numeric" value="10"></label>
        </div>
        <p class="hint">Mettez 0 pour ne pas avoir de pause.</p>
      </div>

      <div class="card form-card">
        <h2>Recaves</h2>
        <label class="switch-row"><input type="checkbox" id="rebuy"> Recaves autorisées</label>
        <div class="stack" id="rebBox" hidden>
          <label class="field"><span>Recaves possibles jusqu’au niveau n° (vide = jusqu’à la fin)</span>
            <input id="rebLvl" inputmode="numeric" placeholder="Ex. : 6"></label>
          <label class="field"><span>Nombre maximum de recaves par joueur (vide = illimité)</span>
            <input id="rebMax" inputmode="numeric" placeholder="Ex. : 2"></label>
          <p class="hint">Les recaves se ferment automatiquement au niveau indiqué ou quand un joueur atteint son maximum.</p>
        </div>
      </div>

      <div class="card form-card">
        <h2>Inscriptions</h2>
        <label class="field"><span>Encore ouvertes après le démarrage (minutes)</span>
          <input id="reg" inputmode="numeric" value="0"></label>
        <p class="hint">Avant le démarrage, les inscriptions sont toujours ouvertes. 0 = closes dès le lancement.</p>
      </div>

      <div class="sticky-cta">
        <p class="error" id="err" role="alert"></p>
        <button class="btn primary big" id="go" type="submit">Créer le tournoi</button>
      </div>
    </form>
  </section>`;

  const renderRows = () => {
    $("#rows").innerHTML = `<div class="blind-head"><span>#</span><span>Petite</span><span>Grosse</span><span>Ante</span><span></span></div>` +
      rows.map((r, i) => `<div class="blind-row">
        <span class="lvl">${i + 1}</span>
        <input inputmode="numeric" data-i="${i}" data-k="sb" value="${esc(r.sb)}" aria-label="Petite blinde, niveau ${i + 1}">
        <input inputmode="numeric" data-i="${i}" data-k="bb" value="${esc(r.bb)}" aria-label="Grosse blinde, niveau ${i + 1}">
        <input inputmode="numeric" data-i="${i}" data-k="ante" value="${esc(r.ante)}" aria-label="Ante, niveau ${i + 1}">
        <button type="button" class="icon" data-del="${i}" aria-label="Supprimer le niveau ${i + 1}">${ico("x", 18)}</button>
      </div>`).join("");
  };
  renderRows();

  $("#rows").addEventListener("input", (e) => {
    const i = e.target.dataset.i;
    if (i !== undefined) rows[i][e.target.dataset.k] = e.target.value;
  });
  $("#rows").addEventListener("click", (e) => {
    const d = e.target.closest("[data-del]");
    if (d && rows.length > 1) { rows.splice(Number(d.dataset.del), 1); renderRows(); }
  });
  $("#addRow").addEventListener("click", () => {
    const l = rows[rows.length - 1] || { sb: 25, bb: 50, ante: 0 };
    rows.push({ sb: Number(l.sb) * 2 || 50, bb: Number(l.bb) * 2 || 100, ante: l.ante });
    renderRows();
  });
  const renderChips = () => {
    $("#chips").innerHTML = chips.map((c, i) => `<div class="chip-cfg">
        <input type="color" data-ci="${i}" data-ck="c" value="${esc(c.c)}" aria-label="Couleur du jeton ${i + 1}">
        <input inputmode="numeric" data-ci="${i}" data-ck="v" value="${esc(c.v)}" aria-label="Valeur du jeton ${i + 1}">
        <button type="button" class="icon" data-cdel="${i}" aria-label="Supprimer le jeton ${i + 1}">${ico("x", 18)}</button>
      </div>`).join("");
  };
  renderChips();
  $("#chips").addEventListener("input", (e) => {
    const i = e.target.dataset.ci;
    if (i !== undefined) chips[i][e.target.dataset.ck] = e.target.value;
  });
  $("#chips").addEventListener("click", (e) => {
    const d = e.target.closest("[data-cdel]");
    if (d && chips.length > 1) { chips.splice(Number(d.dataset.cdel), 1); renderChips(); }
  });
  $("#addChip").addEventListener("click", () => {
    if (chips.length >= 10) return;
    const m = Math.max(0, ...chips.map((c) => Number(c.v) || 0));
    chips.push({ v: m ? m * 2 : 5, c: "#3395ff" });
    renderChips();
  });
  $("#rebuy").addEventListener("change", (e) => { $("#rebBox").hidden = !e.target.checked; });
  const syncPz = () => {
    const ref = $("#pzMode").value === "winner_refund";
    $("#pcBox").hidden = ref; $("#pzRef").hidden = !ref;
    $("#pzBox").hidden = !(Number($("#buyin").value.replace(",", ".")) > 0);
    const s = ["#pc1", "#pc2", "#pc3"].reduce((a, id) => a + (Number($(id).value.replace(",", ".")) || 0), 0);
    $("#pzHint").textContent = `Total : ${Math.round(s * 100) / 100} %` + (Math.abs(s - 100) > 0.01 ? " — doit faire 100" : " ✓");
  };
  ["#buyin", "#pc1", "#pc2", "#pc3", "#pzMode"].forEach((id) => $(id).addEventListener("input", syncPz));

  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#err");
    const fail = (m) => { err.textContent = m; };
    err.textContent = "";
    const int = (sel) => { const v = $(sel).value.trim(); return v === "" ? 0 : Number(v); };
    const isInt = Number.isInteger;

    const name = $("#name").value.trim();
    const maxP = int("#max"), stack = int("#stack"), dur = int("#dur");
    const brkEvery = int("#brkEvery"), brkDur = int("#brkDur"), regMin = int("#reg");
    const reb = $("#rebuy").checked;
    const rebRaw = $("#rebLvl").value.trim();
    const buyIn = Number($("#buyin").value.replace(",", ".")) || 0;

    if (!name) return fail("Donnez un nom au tournoi.");
    if (!isInt(maxP) || maxP < 2 || maxP > 500) return fail("Le nombre de joueurs doit être entre 2 et 500.");
    if (!isInt(stack) || stack <= 0) return fail("Le stack initial doit être un nombre positif.");
    if (!isInt(dur) || dur <= 0) return fail("La durée d’un niveau doit être d’au moins 1 minute.");
    if (!isInt(brkEvery) || brkEvery < 0 || !isInt(brkDur) || brkDur < 0) return fail("Réglage des pauses invalide.");
    if (!isInt(regMin) || regMin < 0) return fail("La durée des inscriptions est invalide.");
    if (buyIn < 0 || buyIn > 100000) return fail("Le buy-in est invalide.");
    const rebMaxRaw = $("#rebMax").value.trim();
    const rebMax = rebMaxRaw === "" ? null : Number(rebMaxRaw);
    if (reb && rebMax !== null && (!isInt(rebMax) || rebMax < 1)) return fail("Le maximum de recaves doit être un entier d’au moins 1.");
    let pcs = [];
    const refund = buyIn > 0 && $("#pzMode").value === "winner_refund";
    if (refund) pcs = [100];
    else if (buyIn > 0) {
      pcs = ["#pc1", "#pc2", "#pc3"].map((id) => Number($(id).value.replace(",", ".")) || 0);
      while (pcs.length > 1 && pcs[pcs.length - 1] === 0) pcs.pop();
      if (pcs.some((x) => x <= 0)) return fail("Renseignez les pourcentages des places payées, sans trou.");
      const sum = pcs.reduce((a, x) => a + x, 0);
      if (Math.abs(sum - 100) > 0.01) return fail(`La répartition des gains doit totaliser 100 % (actuellement ${Math.round(sum * 100) / 100} %).`);
    }
    for (let i = 0; i < rows.length; i++) {
      const s = Number(rows[i].sb), b = Number(rows[i].bb), a = Number(rows[i].ante || 0);
      if (!isInt(s) || s <= 0 || !isInt(b) || b < s || !isInt(a) || a < 0)
        return fail(`Niveau ${i + 1} : la grosse blinde doit être supérieure ou égale à la petite, et l’ante positive ou nulle.`);
    }

    const chipsOut = chips.map((c) => ({ v: Number(c.v), c: String(c.c) })).sort((x, y) => x.v - y.v);
    if (chipsOut.some((c) => !isInt(c.v) || c.v <= 0)) return fail("La valeur de chaque jeton doit être un entier positif.");
    if (new Set(chipsOut.map((c) => c.v)).size !== chipsOut.length) return fail("Deux jetons ont la même valeur.");

    const levels = [], playIdx = [];
    rows.forEach((r, i) => {
      levels.push({ small_blind: Number(r.sb), big_blind: Number(r.bb), ante: Number(r.ante || 0), duration_min: dur });
      playIdx.push(levels.length);
      if (brkEvery > 0 && brkDur > 0 && (i + 1) % brkEvery === 0 && i < rows.length - 1)
        levels.push({ is_break: true, duration_min: brkDur });
    });

    let rebuyUntil = null;
    if (reb && rebRaw !== "") {
      const n = Number(rebRaw);
      if (!isInt(n) || n < 1 || n > rows.length) return fail(`Le niveau de fin des recaves doit être entre 1 et ${rows.length}.`);
      rebuyUntil = playIdx[n - 1];
      if (levels[rebuyUntil] && levels[rebuyUntil].is_break) rebuyUntil += 1; // recaves ouvertes pendant la pause suivante
    }

    const btn = $("#go");
    btn.disabled = true;
    try {
      const res = await rpc("create_tournament", {
        p_name: name, p_max_players: maxP, p_starting_stack: stack,
        p_rebuys_allowed: reb, p_rebuy_until_level: rebuyUntil,
        p_registration_minutes: regMin, p_levels: levels,
      });
      if (buyIn > 0) {
        try { await rpc("admin_set_prize", { p_tid: res.tournament_id, p_buy_in: buyIn, p_percents: pcs }); }
        catch { /* réglable ensuite dans « Gérer » */ }
      }
      if (buyIn > 0) {
        try { await rpc("admin_set_prize_options", { p_tid: res.tournament_id, p_mode: refund ? "winner_refund" : "percent", p_round: Number($("#pzRound").value) }); }
        catch { toast("Options de gains non appliquées : migration SQL manquante."); }
      }
      if (reb && rebMax !== null) {
        try { await rpc("admin_set_rebuy_limit", { p_tid: res.tournament_id, p_max: rebMax }); }
        catch { /* migration SQL de l’étape 5 non appliquée */ }
      }
      try { await rpc("admin_set_chips", { p_tid: res.tournament_id, p_chips: chipsOut }); }
      catch { /* migration SQL des jetons non appliquée : liste par défaut */ }
      saveEntry(res.code, { tid: res.tournament_id, secret: res.admin_secret });
      location.hash = `#/created/${res.code}`;
    } catch (ex) {
      fail(friendly(ex));
      btn.disabled = false;
    }
  });
}

/* ---------- tournoi créé : code + secret ---------- */
function viewCreated(code) {
  const entry = getEntry(code);
  if (!entry) { location.hash = `#/t/${code}`; return; }
  const link = joinLink(code);
  app.innerHTML = `<section class="screen">
    <header class="top"><span class="okmark">${ico("check", 20)}</span><h1>Tournoi créé</h1></header>
    <div class="card ticket center">
      <div class="label">Code à donner aux joueurs</div>
      <div class="code">${esc(code)}</div>
      <div class="row">
        <button class="btn small" data-copy="${esc(code)}">${ico("copy", 18)}Copier le code</button>
        <button class="btn small" data-share="${esc(link)}">${ico("share", 18)}Partager le lien</button>
        <button class="btn small" data-qr="${esc(link)}" data-qrcode="${esc(code)}">${ico("qr", 18)}QR code</button>
      </div>
    </div>
    <div class="card">
      <div class="label">Secret administrateur</div>
      <div class="secret">${esc(entry.secret)}</div>
      <button class="btn small" data-copy="${esc(entry.secret)}">${ico("copy", 18)}Copier le secret</button>
      <p class="hint">Gardez-le précieusement : il permet de retrouver l’administration depuis un autre appareil ou si vous effacez les données du navigateur. Ne le partagez pas aux joueurs.</p>
    </div>
    <a class="btn primary big" href="#/t/${esc(code)}">Ouvrir le salon</a>
  </section>`;
}

/* ---------- rejoindre / récupérer l'administration ---------- */
function viewJoin(prefill) {
  app.innerHTML = `<section class="screen">
    <header class="top"><a class="back" href="#/" aria-label="Retour">${ico("chevron-left", 22)}</a><h1>Rejoindre un tournoi</h1></header>
    <form id="f" class="stack" novalidate>
      <label class="field"><span>Code du tournoi</span>
        <input id="code" class="code-input" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(prefill)}"></label>
      <label class="field"><span>Votre pseudo</span>
        <input id="nick" maxlength="20" autocomplete="nickname" placeholder="Ex. : Alex"></label>
      <p class="error" id="err" role="alert"></p>
      <button class="btn primary big" id="go" type="submit">Rejoindre</button>
    </form>
    <details>
      <summary>Je suis l’organisateur</summary>
      <div class="stack">
        <label class="field"><span>Secret administrateur</span>
          <input id="secret" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
        <p class="error" id="err2" role="alert"></p>
        <button type="button" class="btn" id="claim">Récupérer l’administration</button>
      </div>
    </details>
  </section>`;
  const codeEl = $("#code");
  codeEl.addEventListener("input", () => { codeEl.value = codeEl.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); });
  if (prefill) $("#nick").focus();

  $("#f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#err"), btn = $("#go");
    err.textContent = "";
    const code = codeEl.value.trim().toUpperCase(), nick = $("#nick").value.trim();
    if (code.length !== 6) { err.textContent = "Le code contient 6 caractères."; return; }
    if (nick.length < 2) { err.textContent = "Le pseudo doit contenir au moins 2 caractères."; return; }
    btn.disabled = true;
    try {
      const tid = await rpc("join_tournament", { p_code: code, p_nickname: nick });
      saveEntry(code, { tid });
      location.hash = `#/t/${code}`;
    } catch (ex) {
      err.textContent = friendly(ex);
      btn.disabled = false;
    }
  });

  $("#claim").addEventListener("click", async () => {
    const err = $("#err2"), btn = $("#claim");
    err.textContent = "";
    const code = codeEl.value.trim().toUpperCase(), secret = $("#secret").value.trim();
    if (code.length !== 6 || !secret) { err.textContent = "Saisissez le code du tournoi et le secret."; return; }
    btn.disabled = true;
    try {
      const tid = await rpc("claim_admin", { p_code: code, p_secret: secret });
      saveEntry(code, { tid, secret });
      location.hash = `#/t/${code}`;
    } catch (ex) {
      err.textContent = friendly(ex);
      btn.disabled = false;
    }
  });
}

/* ---------- salon d'attente (temps réel) ---------- */
async function viewLobby(code) {
  const token = routeId;
  app.innerHTML = spinner();
  try {
    const session = await ensureSession();
    const { data: t, error } = await sb.from("tournaments").select("id").eq("code", code).maybeSingle();
    if (error) throw error;
    if (token !== routeId) return;
    if (!t) {
      toast("Inscrivez-vous d’abord pour rejoindre ce tournoi.");
      location.hash = `#/join/${code}`;
      return;
    }
    const isAdmin = await rpc("is_admin", { p_tid: t.id });
    if (token !== routeId) return;
    setLast(code);
    const ctx = { uid: session.user.id, isAdmin, code };
    let dash = null, mode = null, finalEvents = null, lastState = null;
    // Journal des éliminations (pour les trophées) : chargé une seule fois à la fin du tournoi
    const loadFinalEvents = async () => {
      finalEvents = [];
      try {
        const { data, error } = await sb.from("elimination_events").select("*").eq("tournament_id", t.id).order("id");
        if (error) throw error;
        finalEvents = data || [];
        if (token === routeId && mode === "final" && lastState) renderFinal(app, lastState, ctx, finalEvents);
      } catch { /* trophées indisponibles : le reste de l’écran fonctionne */ }
    };
    const stop = watchTournament(t.id, (state) => {
      if (token !== routeId) return;
      curState = state; curCtx = ctx;
      const st = state.tournament.status;
      maybeShowDealer(state);
      const m = st === "registration" ? "lobby" : st === "finished" ? "final" : "dash";
      if (m !== mode) {
        if (dash) { dash.destroy(); dash = null; }
        mode = m;
        app.innerHTML = "";
        document.body.classList.toggle("dash-mode", m !== "lobby");
        if (m === "dash") dash = mountDashboard(app, { ...ctx, tid: t.id, refresh: () => stop.reload && stop.reload() });
      }
      if (m === "lobby") renderLobby(state, ctx);
      else if (m === "final") {
        lastState = state;
        renderFinal(app, state, ctx, finalEvents || []);
        if (finalEvents === null) loadFinalEvents();
      }
      else dash.update(state);
      refreshAvatarPicker(state.players);
      maybePromptAvatar(state, ctx);
    }, setConn);
    reloadCurrent = () => stop.reload && stop.reload();
    stopWatch = () => { stop(); if (dash) dash.destroy(); document.body.classList.remove("dash-mode"); };
  } catch (ex) {
    if (token !== routeId) return;
    app.innerHTML = `<section class="screen center"><div class="card">
      <p class="error">${esc(friendly(ex))}</p>
      <button class="btn" onclick="location.reload()">Réessayer</button>
      <a class="btn" href="#/">Accueil</a></div></section>`;
  }
}

const lobbySeen = { tid: null, av: new Map(), pop: new Map() };
function renderLobby({ tournament: t, players }, { uid, isAdmin, code }) {
  // Animation d'arrivée : un joueur nouveau (ou son nouvel avatar) rebondit pendant ~1 s
  const now = Date.now();
  if (lobbySeen.tid !== t.id) {
    lobbySeen.tid = t.id;
    lobbySeen.av = new Map(players.map((p) => [p.id, p.avatar || null]));
    lobbySeen.pop = new Map();
  } else {
    players.forEach((p) => {
      if (!lobbySeen.av.has(p.id) || lobbySeen.av.get(p.id) !== (p.avatar || null)) lobbySeen.pop.set(p.id, now + 1200);
      lobbySeen.av.set(p.id, p.avatar || null);
    });
  }
  const isPop = (p) => (lobbySeen.pop.get(p.id) || 0) > now;
  const status = { registration: "Inscriptions ouvertes", running: "En cours", paused: "En pause", finished: "Terminé" }[t.status];
  const entry = getEntry(code);
  const notice = t.status === "registration" ? "" :
    `<div class="card"><p class="sub">Le tournoi a démarré. Le tableau de bord arrive à l’étape suivante.</p></div>`;
  app.innerHTML = `<section class="screen">
    <header class="top"><a class="back" href="#/" aria-label="Accueil">${ico("chevron-left", 22)}</a><h1>${esc(t.name)}</h1></header>
    <div class="card ticket center">
      <div class="label">Code du tournoi</div>
      <div class="code">${esc(t.code)}</div>
      <div class="row">
        <button class="btn small" data-copy="${esc(t.code)}">${ico("copy", 18)}Copier le code</button>
        <button class="btn small" data-share="${esc(joinLink(t.code))}">${ico("share", 18)}Partager le lien</button>
        <button class="btn small" data-qr="${esc(joinLink(t.code))}" data-qrcode="${esc(t.code)}">${ico("qr", 18)}QR code</button>
      </div>
    </div>
    ${seatingCard(players, uid)}
    <div class="chips">
      <span class="chip ${t.status === "running" ? "live" : ""}">${status}</span>
      <span class="chip">Stack ${fmt(t.starting_stack)}</span>
      <span class="chip">Recaves : ${t.rebuys_allowed ? "oui" : "non"}${t.rebuys_allowed && t.max_rebuys_per_player ? ` (max ${t.max_rebuys_per_player})` : ""}</span>
      ${Number(t.buy_in) > 0 ? `<span class="chip">Buy-in ${Number(t.buy_in).toLocaleString("fr-FR")} €</span>` : ""}
    </div>
    ${notice}
    <div class="card">
      <h2>Participants <span class="count">${players.length} / ${t.max_players}</span></h2>
      ${players.length ? `<ul class="players">${players.map((p) => `<li class="${isPop(p) ? "pop" : ""}">
          <span class="avatar">${esc(avEmoji(p) || [...p.nickname][0].toUpperCase())}</span>
          <span class="pname">${esc(p.nickname)}</span>
          ${p.user_id === uid ? `<span class="badge">Vous</span>` : ""}
          ${p.status === "eliminated" ? `<span class="badge out">Éliminé</span>` : ""}
        </li>`).join("")}</ul>` : `<p class="empty">Aucun joueur inscrit pour le moment.</p>`}
    </div>
    ${isAdmin ? `<div class="card admin-card">
      <h2>Organisateur</h2>
      <p class="sub">Vous avez les droits d’administration sur ce tournoi.</p>
      ${t.status !== "finished" ? (players.some((p) => p.user_id === uid)
        ? `<p class="hint">Vous participez aussi en tant que joueur.</p>`
        : `<button class="btn" data-adminjoin="1">${ico("users", 18)}Participer au tournoi</button>`) : ""}
      ${t.status !== "finished" ? `<div class="draw"><label class="field"><span>Joueurs par table</span><input id="tbl-size" inputmode="numeric" value="${esc(tableSize)}"></label><button class="btn" data-draw="${t.id}" data-has="${players.some((p) => p.table_no != null) ? 1 : 0}">${ico("dice", 18)}${players.some((p) => p.table_no != null) ? "Refaire le tirage" : "Tirer au sort les places"}</button></div>` : ""}
      ${t.status === "registration" ? `<button class="btn primary big" data-start="${t.id}" ${players.length < 2 ? "disabled" : ""}>Démarrer le tournoi</button>
      ${players.length < 2 ? `<p class="hint">Il faut au moins 2 joueurs inscrits pour démarrer (actuellement ${players.length}).</p>` : ""}` : ""}
      ${entry && entry.secret ? `<button class="btn small" data-copy="${esc(entry.secret)}">Copier le secret administrateur</button>` : ""}
    </div>` : ""}
  </section>`;
}

/* ---------- plan de table (tirage au sort) ---------- */
function seatingCard(players, uid) {
  const seated = players.filter((p) => p.table_no != null);
  if (!seated.length) return "";
  const me = seated.find((p) => p.user_id === uid);
  return `<div class="card seats"><h2>Placement aux tables</h2>
    ${me ? `<div class="myseat">Votre place : <b>Table ${me.table_no} · Siège ${me.seat_no}</b></div>` : ""}
    ${seatTables(seated, uid)}
  </div>`;
}

/* ---------- QR code plein écran (touchez pour fermer) ---------- */
async function showQr(link, code) {
  let ov = document.getElementById("qr-ov");
  if (!ov) {
    ov = document.createElement("div");
    ov.id = "qr-ov";
    ov.className = "qr-ov";
    ov.addEventListener("click", () => { ov.hidden = true; });
    document.body.appendChild(ov);
  }
  ov.hidden = false;
  ov.innerHTML = `<div class="qr-card"><div class="qr-box" id="qr-box"><div class="spinner"></div></div>
    <div class="qr-code">${esc(code || "")}</div><p class="qr-hint">Scannez pour rejoindre · touchez pour fermer</p></div>`;
  const svg = await qrSvg(link);
  const box = ov.querySelector("#qr-box");
  if (box) box.innerHTML = svg || `<p class="qr-err">QR code indisponible. Utilisez le code ou le lien.</p>`;
}

/* ---------- avatar : ouverture unique de la grille de choix (1re arrivée) ---------- */
function maybePromptAvatar(state, ctx) {
  const me = state.players.find((p) => p.user_id === ctx.uid);
  if (!me || me.avatar || state.tournament.status === "finished" || avatarPrompted.has(me.id)) return;
  avatarPrompted.add(me.id);
  openAvatarPicker({ tid: state.tournament.id, players: state.players, me });
}

/* ---------- roue du dealer : seulement au lancement de la partie, une seule fois par appareil ----------
   - le tirage doit être récent (< 30 s, heure serveur) : un rechargement plus tard ne rejoue rien ;
   - l'appareil mémorise ce qu'il a déjà vu : un rechargement dans les 30 s ne rejoue pas non plus.
   Repère de temps : dealer_drawn_at s'il existe, sinon le début du 1er niveau (level_started_at). */
const DEALER_FRESH_MS = 30000;
const dealerChecked = new Set();
let clockReady = null;
const ensureClock = () => (clockReady = clockReady || syncClock().catch(() => { clockReady = null; }));
const seenGet = () => { try { return JSON.parse(localStorage.getItem("poker.dealerSeen")) || {}; } catch { return {}; } };
const seenSet = (o) => { try { localStorage.setItem("poker.dealerSeen", JSON.stringify(o)); } catch { /* stockage indisponible */ } };
async function maybeShowDealer(state) {
  const t = state.tournament, dealerId = t.dealer_player_id;
  if (t.status !== "running" || !dealerId) return;
  const mark = t.dealer_drawn_at || dealerId;
  const key = `${t.id}|${mark}`;
  if (dealerChecked.has(key) || seenGet()[t.id] === mark) return;
  const first = state.levels[0];
  const ref = t.dealer_drawn_at || (first && t.current_level === first.level ? t.level_started_at : null);
  if (!ref) return; // pas au lancement : pas de roue
  dealerChecked.add(key); // une seule évaluation par chargement de page
  await ensureClock();
  const age = serverNow() - parseTs(ref);
  if (!(age >= -5000 && age < DEALER_FRESH_MS)) return;
  if (!state.players.some((p) => p.id === dealerId)) return;
  const seen = seenGet();
  seen[t.id] = mark;
  seenSet(seen);
  openDealerWheel({ players: state.players, dealerId });
}

/* ---------- démarrage : en fin de fichier, une fois toutes les constantes initialisées ---------- */
window.addEventListener("hashchange", route);
route();
