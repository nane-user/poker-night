/* Roue des avatars : le SERVEUR tire l'avatar au hasard (parmi les libres), la roue ne fait que l'animer. */
import { rpc, friendly } from "./api.js";
import { AVATARS } from "./avatars.js";

const N = AVATARS.length, SLICE = 360 / N, R = 100;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pt = (deg, r) => { const a = (deg * Math.PI) / 180; return [r * Math.sin(a), -r * Math.cos(a)]; };

function wheelSvg(taken) {
  const slices = AVATARS.map((a, i) => {
    const [x0, y0] = pt(i * SLICE, R), [x1, y1] = pt((i + 1) * SLICE, R);
    const mid = i * SLICE + SLICE / 2, [tx, ty] = pt(mid, 68);
    const used = taken.has(a.k);
    return `<path d="M0 0 L${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z" fill="${used ? "#3a3a3a" : i % 2 ? "#2b2412" : "#1a1608"}" stroke="#e8c26a" stroke-width="1"/>
      <text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" font-size="17" text-anchor="middle" dominant-baseline="central" opacity="${used ? 0.3 : 1}" transform="rotate(${mid} ${tx.toFixed(2)} ${ty.toFixed(2)})">${a.e}</text>`;
  }).join("");
  return `<svg class="wh-wheel" viewBox="-104 -104 208 208" aria-hidden="true"><circle r="103" fill="#e8c26a"/>${slices}<circle r="10" fill="#e8c26a"/><circle r="5" fill="#14110a"/></svg>`;
}

export function openWheel({ tid, players, me, onDone }) {
  if (!me || document.getElementById("wheel-ov")) return;
  const taken = new Set(players.filter((p) => p.id !== me.id && p.avatar).map((p) => p.avatar));
  const free = AVATARS.filter((a) => !taken.has(a.k)).length;
  const ov = document.createElement("div");
  ov.id = "wheel-ov";
  ov.className = "wheel-ov";
  ov.innerHTML = `<div class="wh-card">
    <h2>Ta mascotte de poker</h2>
    <p class="wh-sub">Tourne la roue : le hasard choisit ton avatar. ${taken.size ? `(${free} encore libre${free > 1 ? "s" : ""}, les autres sont grisés)` : ""}</p>
    <div class="wh-wrap"><div class="wh-pointer">▼</div>${wheelSvg(taken)}</div>
    <div class="wh-result" id="wh-res"></div>
    <button class="btn primary big" id="wh-spin">🎡 Tourner la roue</button>
    <button class="btn" id="wh-close">Fermer</button>
  </div>`;
  document.body.appendChild(ov);
  document.body.classList.add("no-scroll");

  const svg = ov.querySelector(".wh-wheel"), btn = ov.querySelector("#wh-spin"), res = ov.querySelector("#wh-res");
  let angle = 0, busy = false;
  const close = () => {
    if (busy) return;
    ov.remove();
    document.body.classList.remove("no-scroll");
  };
  ov.querySelector("#wh-close").addEventListener("click", close);

  btn.addEventListener("click", async () => {
    if (busy) return;
    busy = true; btn.disabled = true; res.textContent = "";
    let key;
    try {
      key = await rpc("spin_avatar", { p_tid: tid });
    } catch (ex) {
      res.textContent = friendly(ex);
      busy = false; btn.disabled = false;
      return;
    }
    const idx = Math.max(0, AVATARS.findIndex((a) => a.k === key));
    const center = idx * SLICE + SLICE / 2;
    const jitter = (Math.random() - 0.5) * SLICE * 0.6;
    angle = Math.ceil(angle / 360) * 360 + 360 * 5 + (360 - center) + jitter; // l'avatar tiré s'arrête sous la flèche
    svg.style.transform = `rotate(${angle}deg)`;
    setTimeout(() => {
      const a = AVATARS[idx];
      res.textContent = `${a.e} ${a.n} !`;
      btn.textContent = "🎡 Tourner encore";
      busy = false; btn.disabled = false;
      if (onDone) onDone(key);
    }, 4400);
  });
}

/* Roue du dealer : animation du tirage effectué par le serveur */
export function openDealerWheel({ players, dealerId }) {
  const dealer = players.find((p) => p.id === dealerId);
  if (!dealer) return;

  const name = dealer.username || dealer.pseudo || dealer.name || "Dealer";

  const ov = document.createElement("div");
  ov.className = "wheel-ov";
  ov.innerHTML = `
    <div class="wh-card">
      <h2>🎰 Dealer désigné !</h2>
      <p class="wh-result">${esc(name)}</p>
      <button class="btn primary" id="dealer-close">Continuer</button>
    </div>
  `;

  document.body.appendChild(ov);
  document.body.classList.add("no-scroll");

  ov.querySelector("#dealer-close").addEventListener("click", () => {
    ov.remove();
    document.body.classList.remove("no-scroll");
  });
}
/* Roue du dealer : affichage du joueur désigné */
export function openDealerWheel({ players, dealerId }) {
  const dealer = players.find((p) => p.id === dealerId);
  if (!dealer) return;

  const name = dealer.username || dealer.pseudo || dealer.name || "Dealer";

  const ov = document.createElement("div");
  ov.className = "wheel-ov";
  ov.innerHTML = `
    <div class="wh-card">
      <h2>🎰 Dealer désigné !</h2>
      <p class="wh-result">${esc(name)}</p>
      <button class="btn primary" id="dealer-close">Continuer</button>
    </div>
  `;

  document.body.appendChild(ov);
  document.body.classList.add("no-scroll");

  ov.querySelector("#dealer-close").addEventListener("click", () => {
    ov.remove();
    document.body.classList.remove("no-scroll");
  });
}
