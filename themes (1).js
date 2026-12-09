/* Thèmes « Nocturne » : sombre (référence) et clair. Choix local à chaque appareil (aucune donnée en base). */
export const THEMES = [
  { k: "dark", n: "Sombre", c: ["#0C0C0E", "#4A7DFF"] },
  { k: "light", n: "Clair", c: ["#FAFAFB", "#2F5BEA"] },
];
const KEY = "poker.theme";

export function getTheme() {
  try { const k = localStorage.getItem(KEY); return THEMES.some((t) => t.k === k) ? k : "dark"; } // anciens thèmes → sombre
  catch { return "dark"; }
}

export function applyTheme(k, save = true) {
  if (!THEMES.some((t) => t.k === k)) k = "dark";
  document.documentElement.dataset.theme = k;
  if (save) { try { localStorage.setItem(KEY, k); } catch { /* stockage indisponible */ } }
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#0C0C0E";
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
