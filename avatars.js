/* Avatars « poker » : la clé est stockée en base, le reste n'est que de l'affichage. */
// Avatars sélectionnables (l'ordre est celui de la grille).
export const AVATARS = [
  { k: "shark", e: "🦈", n: "Le Requin" },
  { k: "fish", e: "🐟", n: "Le Fish" },
  { k: "joker", e: "🃏", n: "Le Joker" },
  { k: "pro", e: "😎", n: "Le Bluffeur" },
  { k: "king", e: "👑", n: "Le Roi" },
  { k: "fox", e: "🦊", n: "Le Renard" },
  { k: "snake", e: "🐍", n: "Le Serpent" },
  { k: "wolf", e: "🐺", n: "Le Loup" },
  { k: "rat", e: "🐀", n: "Le Rat" },
  { k: "gent", e: "🎩", n: "Le Gentleman" },
  { k: "robot", e: "🤖", n: "Le Robot" },
  { k: "ice", e: "🧊", n: "Le Glaçon" },
];
// Avatars retirés de la sélection, mais toujours affichés pour les joueurs d'anciens tournois.
const LEGACY = [{ k: "cowboy", e: "🤠", n: "Le Cowboy" }];
const BY_KEY = Object.fromEntries([...AVATARS, ...LEGACY].map((a) => [a.k, a]));
export const avatarOf = (p) => (p && BY_KEY[p.avatar]) || null;
export const avEmoji = (p) => (avatarOf(p) ? avatarOf(p).e : "");
export const withAv = (p) => (avatarOf(p) ? `${avatarOf(p).e} ${p.nickname}` : p.nickname);
