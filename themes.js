/* Thèmes visuels : choix local à chaque appareil (aucune donnée en base). */
export const THEMES = [
  { k: "classic", n: "Classique", c: ["#0e4634", "#efe6cf"] },
  { k: "vegas", n: "Vegas", c: ["#3a1366", "#ff4fa6"] },
  { k: "western", n: "Western", c: ["#4a2c17", "#e9c98d"] },
  { k: "speakeasy", n: "Speakeasy", c: ["#3a0f17", "#e8d9b5"] },
  { k: "ice", n: "Glacier", c: ["#0f3b5a", "#d6efff"] },
];
const KEY = "poker.theme";

export function getTheme() {
  try { const k = localStorage.getItem(KEY); return THEMES.some((t) => t.k === k) ? k : "classic"; }
  catch { return "classic"; }
}

export function applyTheme(k, save = true) {
  if (!THEMES.some((t) => t.k === k)) k = "classic";
  document.documentElement.dataset.theme = k;
  if (save) { try { localStorage.setItem(KEY, k); } catch { /* stockage indisponible */ } }
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#050907";
  document.querySelectorAll("[data-theme-set]").forEach((b) => { b.classList.toggle("on", b.dataset.themeSet === k); b.setAttribute("aria-pressed", String(b.dataset.themeSet === k)); });
}

export const themeButtons = () => `<div class="theme-row" role="group" aria-label="Thème visuel">${THEMES.map((t) =>
  `<button type="button" class="theme-btn${t.k === getTheme() ? " on" : ""}" data-theme-set="${t.k}" aria-pressed="${t.k === getTheme()}"><i style="--sw1:${t.c[0]};--sw2:${t.c[1]}" aria-hidden="true"></i>${t.n}</button>`).join("")}</div>`;

/* Autonome : s'active dès que le module est chargé (ne dépend pas d'app.js). */
applyTheme(getTheme(), false);
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-theme-set]");
  if (b) applyTheme(b.dataset.themeSet);
});
