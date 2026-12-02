/* Thèmes visuels : choix local à chaque appareil (aucune donnée en base). */
export const THEMES = [
  { k: "classic", n: "Classique", e: "♠️" },
  { k: "vegas", n: "Vegas", e: "🎰" },
  { k: "western", n: "Western", e: "🤠" },
  { k: "speakeasy", n: "Speakeasy", e: "🥃" },
  { k: "ice", n: "Glacier", e: "🧊" },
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
  if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#08150f";
  document.querySelectorAll("[data-theme-set]").forEach((b) => b.classList.toggle("on", b.dataset.themeSet === k));
}

export const themeButtons = () => `<div class="theme-row" role="group" aria-label="Thème visuel">${THEMES.map((t) =>
  `<button type="button" class="theme-btn${t.k === getTheme() ? " on" : ""}" data-theme-set="${t.k}">${t.e} ${t.n}</button>`).join("")}</div>`;

/* Autonome : s'active dès que le module est chargé (ne dépend pas d'app.js). */
applyTheme(getTheme(), false);
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-theme-set]");
  if (b) applyTheme(b.dataset.themeSet);
});
