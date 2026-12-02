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

/* ---------- Roue du dealer : le serveur choisit, la roue anime ---------- */
export function openDealerWheel({ players, dealerId }) {
  const list = players.filter((p) => p.id);
  const idx = list.findIndex((p) => p.id === dealerId);

  if (idx < 0 || document.getElementById("wheel-ov")) return;

  const n = list.length;
  const slice = 360 / n;

  const short = (s) => (s.length > 9 ? s.slice(0, 8) + "…" : s);
  const fills = ["#1a1608", "#2b2412", "#3a2f14"];

  const slices = list.map((p, i) => {
    const [x0, y0] = pt(i * slice, R);
    const [x1, y1] = pt((i + 1) * slice, R);
    const mid = i * slice + slice / 2;
    const [tx, ty] = pt(mid, 94);
    const left = mid > 180;
    const fill = fills[n % 2 && i === n - 1 ? 2 : i % 2];

    return `<path d="M0 0 L${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 ${slice > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z" fill="${fill}" stroke="#e8c26a" stroke-width="1"/>
      <text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" font-size="${n > 10 ? 8 : 10}" fill="#f4ead2" text-anchor="${left ? "start" : "end"}" dominant-baseline="central" transform="rotate(${left ? mid + 90 : mid - 90} ${tx.toFixed(2)} ${ty.toFixed(2)})">${esc(short(p.nickname || "?"))}</text>`;
  }).join("");

  const ov = document.createElement("div");
  ov.id = "wheel-ov";
  ov.className = "wheel-ov";

  ov.innerHTML = `<div class="wh-card">
    <h2>🔘 Bouton du dealer</h2>
    <p class="wh-sub">Le hasard désigne le dealer…</p>
    <div class="wh-wrap">
      <div class="wh-pointer">▼</div>
      <svg class="wh-wheel" viewBox="-104 -104 208 208" aria-hidden="true">
        <circle r="103" fill="#e8c26a"/>${slices}
        <circle r="10" fill="#e8c26a"/>
        <circle r="5" fill="#14110a"/>
      </svg>
    </div>
    <div class="wh-result" id="wh-res"></div>
    <button class="btn" id="wh-close" hidden>Fermer</button>
  </div>`;

  document.body.appendChild(ov);
  document.body.classList.add("no-scroll");

  const close = () => {
    ov.remove();
    document.body.classList.remove("no-scroll");
  };

  ov.querySelector("#wh-close").addEventListener("click", close);

  const svg = ov.querySelector(".wh-wheel");
  const center = idx * slice + slice / 2;
  const jitter = (Math.random() - 0.5) * slice * 0.5;

  requestAnimationFrame(() => requestAnimationFrame(() => {
    svg.style.transform = `rotate(${360 * 6 + (360 - center) + jitter}deg)`;
  }));

  setTimeout(() => {
    ov.querySelector("#wh-res").textContent =
      `🔘 ${list[idx].nickname} est le dealer !`;

    ov.querySelector("#wh-close").hidden = false;
    setTimeout(close, 12000);
  }, 5400);
}
