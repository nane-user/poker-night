/* Jeu d'icônes SVG (trait 1.75, arrondi) + marque : un seul langage graphique pour toute l'application. */
const P = {
  "chevron-left": `<path d="m15 18-6-6 6-6"/>`,
  "chevron-right": `<path d="m9 6 6 6-6 6"/>`,
  x: `<path d="M18 6 6 18M6 6l12 12"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`,
  check: `<path d="m5 12.5 4.5 4.5L19 7.5"/>`,
  play: `<path d="M7 4.5v15l12-7.5z"/>`,
  pause: `<path d="M8 5v14M16 5v14"/>`,
  next: `<path d="M5 5v14l10-7z"/><path d="M19 5v14"/>`,
  shield: `<path d="M12 3 5 6v5.5c0 4.5 3 7.7 7 9.5 4-1.8 7-5 7-9.5V6z"/><path d="m9 12 2.2 2.2L15.5 10"/>`,
  trophy: `<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v1.5A3 3 0 0 0 8 10.5M16 6h3v1.5a3 3 0 0 1-3 3"/><path d="M12 13v4M8.5 20h7M10 17h4"/>`,
  stack: `<ellipse cx="12" cy="6.5" rx="7" ry="2.8"/><path d="M5 6.5v5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-5"/><path d="M5 11.5v5c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-5"/>`,
  sliders: `<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>`,
  users: `<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19c.4-3.2 2.8-5 6-5s5.6 1.8 6 5"/><path d="M16 5.5a3 3 0 0 1 0 6M18 14.3c1.6.6 2.7 2 3 4.7"/>`,
  eye: `<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>`,
  coffee: `<path d="M4.5 9h11v5a4.5 4.5 0 0 1-4.5 4.5H9A4.5 4.5 0 0 1 4.5 14z"/><path d="M15.5 10.5h1.8a2.2 2.2 0 0 1 0 4.4h-1.8M8 3.5v2M12 3.5v2"/>`,
  dice: `<rect x="4" y="4" width="16" height="16" rx="3.5"/><circle cx="8.8" cy="8.8" r=".9" fill="currentColor"/><circle cx="15.2" cy="15.2" r=".9" fill="currentColor"/><circle cx="12" cy="12" r=".9" fill="currentColor"/>`,
  copy: `<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V7a2 2 0 0 1 2-2h8"/>`,
  share: `<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>`,
  qr: `<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2.5v2.5H14zM19 14v.01M14 19.5h2.5M19 17v3"/>`,
  smile: `<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14c.8 1.2 2 1.8 3.5 1.8s2.7-.6 3.5-1.8"/><path d="M9 9.5v.01M15 9.5v.01"/>`,
  clock: `<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>`,
  table: `<ellipse cx="12" cy="12" rx="9" ry="5.5"/><path d="M7 5.5V4M17 5.5V4M7 18.5V20M17 18.5V20"/>`,
  coins: `<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.8"/>`,
  logout: `<path d="M14 4.5h4.5A1.5 1.5 0 0 1 20 6v12a1.5 1.5 0 0 1-1.5 1.5H14"/><path d="M10 16.5 14.5 12 10 7.5M14.5 12H4"/>`,
};

export const ico = (name, size = 20, cls = "") =>
  `<svg class="ico ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name] || ""}</svg>`;

/* Marque : jeton de casino (bord pointillé ivoire, filet rouge) frappé d'un pique. */
export const chipMark = (size = 64, cls = "") =>
  `<svg class="chipmark ${cls}" width="${size}" height="${size}" viewBox="0 0 64 64" role="img" aria-label="Poker Night">
    <circle cx="32" cy="32" r="30" fill="var(--bg)" stroke="var(--gold)" stroke-width="1.2"/>
    <circle cx="32" cy="32" r="25.5" fill="none" stroke="var(--text)" stroke-width="5" stroke-dasharray="9 11.03" transform="rotate(-11 32 32)"/>
    <circle cx="32" cy="32" r="21" fill="var(--felt)" stroke="var(--gold)" stroke-width="1"/>
    <circle cx="32" cy="32" r="18.2" fill="none" stroke="var(--red)" stroke-width="1"/>
    <path fill="var(--text)" d="M32 19.5c4.6 5.6 11 8.2 11 13.9a5.6 5.6 0 0 1-9.6 3.9c.3 2.4 1.2 4.3 2.7 6.2h-8.2c1.5-1.9 2.4-3.8 2.7-6.2A5.6 5.6 0 0 1 21 33.4c0-5.7 6.4-8.3 11-13.9z"/>
  </svg>`;

/* Séparateur ornemental : filet – carreau – filet */
export const ornament = () => `<div class="orn" aria-hidden="true"><i></i><svg width="10" height="10" viewBox="0 0 10 10"><path d="M5 0 9.5 5 5 10 .5 5z" fill="currentColor"/></svg><i></i></div>`;
