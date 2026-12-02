/* Avatars « poker » : la clé est stockée en base, le reste n'est que de l'affichage. */
export const AVATARS = [
  { k: "shark", e: "🦈", n: "Le Requin" },
  { k: "fish", e: "🐟", n: "Le Poisson" },
  { k: "joker", e: "🃏", n: "Le Joker" },
  { k: "cowboy", e: "🤠", n: "Le Cowboy" },
  { k: "pro", e: "😎", n: "Le Pro" },
  { k: "king", e: "👑", n: "Le Roi" },
  { k: "fox", e: "🦊", n: "Le Renard" },
  { k: "snake", e: "🐍", n: "Le Serpent" },
  { k: "wolf", e: "🐺", n: "Le Loup" },
  { k: "gent", e: "🎩", n: "Le Gentleman" },
  { k: "robot", e: "🤖", n: "Le Robot" },
  { k: "ice", e: "🧊", n: "Le Glaçon" },
];
const BY_KEY = Object.fromEntries(AVATARS.map((a) => [a.k, a]));
export const avatarOf = (p) => (p && BY_KEY[p.avatar]) || null;
export const avEmoji = (p) => (avatarOf(p) ? avatarOf(p).e : "");
export const withAv = (p) => (avatarOf(p) ? `${avatarOf(p).e} ${p.nickname}` : p.nickname);
