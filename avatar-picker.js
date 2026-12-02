/* Choix libre de l'avatar : grille de sélection.
   Les avatars pris par d'autres joueurs du tournoi sont grisés ; le sien est mis en évidence.
   Le serveur (RPC set_avatar) reste l'arbitre : en cas de conflit, il renvoie « Avatar déjà pris ». */
import { rpc, friendly } from "./api.js";
import { AVATARS, avatarOf } from "./avatars.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let current = null; // sélecteur ouvert : { tid, meId, players, busy, msg, onDone, ov }

function render() {
  const s = current;
  if (!s) return;
  const me = s.players.find((p) => p.id === s.meId);
  if (!me) { closeAvatarPicker(); return; }
  const taken = new Set(s.players.filter((p) => p.id !== me.id && p.avatar).map((p) => p.avatar));
  const free = AVATARS.filter((a) => !taken.has(a.k)).length;
  const cur = avatarOf(me);
  s.ov.innerHTML = `<div class="av-card">
    <h2>Ton avatar</h2>
    <p class="av-sub">${cur ? `Actuel : ${cur.e} ${esc(cur.n)}. ` : ""}Choisis ta mascotte${taken.size ? ` (${free} encore libre${free > 1 ? "s" : ""}, les autres sont grisés)` : ""}.</p>
    <div class="av-grid">${AVATARS.map((a) => {
      const used = taken.has(a.k), mine = me.avatar === a.k;
      return `<button type="button" class="av-opt${mine ? " mine" : ""}${used ? " used" : ""}" data-k="${a.k}"
        ${used ? "disabled" : ""} ${s.busy ? "disabled" : ""} aria-pressed="${mine}" title="${esc(a.n)}${used ? " (déjà pris)" : ""}">
        <span class="av-e">${a.e}</span><span class="av-n">${esc(a.n)}</span></button>`;
    }).join("")}</div>
    <div class="av-msg" role="status">${esc(s.msg || "")}</div>
    <button type="button" class="btn" id="av-close"${s.busy ? " disabled" : ""}>Fermer</button>
  </div>`;
}

export function closeAvatarPicker() {
  if (!current) return;
  current.ov.remove();
  document.body.classList.remove("no-scroll");
  current = null;
}

/* Met la grille à jour quand la liste des joueurs change (un autre joueur vient de choisir). */
export function refreshAvatarPicker(players) {
  if (!current) return;
  current.players = players;
  render();
}

export function openAvatarPicker({ tid, players, me, onDone }) {
  if (!me || current) return;
  const ov = document.createElement("div");
  ov.id = "av-ov";
  ov.className = "av-ov";
  document.body.appendChild(ov);
  document.body.classList.add("no-scroll");
  current = { tid, meId: me.id, players, busy: false, msg: "", onDone, ov };

  ov.addEventListener("click", async (e) => {
    const s = current;
    if (!s || s.busy) return;
    if (e.target === ov || e.target.closest("#av-close")) return closeAvatarPicker();
    const b = e.target.closest(".av-opt");
    if (!b || b.disabled) return;
    const key = b.dataset.k;
    const mine = s.players.find((p) => p.id === s.meId);
    if (mine && mine.avatar === key) return closeAvatarPicker(); // déjà le sien
    s.busy = true; s.msg = ""; render();
    try {
      await rpc("set_avatar", { p_tid: s.tid, p_avatar: key });
    } catch (ex) {
      if (current !== s) return;
      s.busy = false;
      s.msg = friendly(ex);
      if (/déjà pris/i.test(s.msg) && !s.players.some((p) => p.id !== s.meId && p.avatar === key))
        s.players = [...s.players, { id: "__taken__" + key, avatar: key }]; // grisé tout de suite, le temps réel confirmera
      render();
      return;
    }
    const cb = s.onDone;
    closeAvatarPicker();
    if (cb) cb(key);
  });
  render();
}
