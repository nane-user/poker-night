/* Roue du dealer : le SERVEUR choisit, la roue ne fait que l'animer. */
const R = 100;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pt = (deg, r) => { const a = (deg * Math.PI) / 180; return [r * Math.sin(a), -r * Math.cos(a)]; };

/* ---------- Roue du dealer : le serveur choisit, la roue anime ---------- */
export function openDealerWheel({ players, dealerId }) {
  const list = players.filter((p) => p.id);
  const idx = list.findIndex((p) => p.id === dealerId);

  if (idx < 0 || document.getElementById("wheel-ov")) return;

  const n = list.length;
  const slice = 360 / n;

  const short = (s) => (s.length > 9 ? s.slice(0, 8) + "…" : s);
  const fills = ["wh-s0", "wh-s1", "wh-s2"];

  const slices = list.map((p, i) => {
    const [x0, y0] = pt(i * slice, R);
    const [x1, y1] = pt((i + 1) * slice, R);
    const mid = i * slice + slice / 2;
    const [tx, ty] = pt(mid, 94);
    const left = mid > 180;
    const fill = fills[n % 2 && i === n - 1 ? 2 : i % 2];

    return `<path d="M0 0 L${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 ${slice > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z" class="${fill}"/>
      <text x="${tx.toFixed(2)}" y="${ty.toFixed(2)}" class="wh-txt" font-size="${n > 10 ? 8 : 10}" text-anchor="${left ? "start" : "end"}" dominant-baseline="central" transform="rotate(${left ? mid + 90 : mid - 90} ${tx.toFixed(2)} ${ty.toFixed(2)})">${esc(short(p.nickname || "?"))}</text>`;
  }).join("");

  const ov = document.createElement("div");
  ov.id = "wheel-ov";
  ov.className = "wheel-ov";

  ov.innerHTML = `<div class="wh-card">
    <h2>Bouton du dealer</h2>
    <p class="wh-sub">Le hasard désigne le dealer…</p>
    <div class="wh-wrap">
      <div class="wh-pointer">▼</div>
      <svg class="wh-wheel" viewBox="-104 -104 208 208" aria-hidden="true">
        <circle r="103" class="wh-rim"/>${slices}
        <circle r="10" class="wh-hub"/>
        <circle r="5" class="wh-hub2"/>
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
      `${list[idx].nickname} est le dealer !`;

    ov.querySelector("#wh-close").hidden = false;
    setTimeout(close, 12000);
  }, 5400);
}
