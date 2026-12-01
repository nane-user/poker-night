import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

export const CONFIG_OK = !SUPABASE_URL.includes("VOTRE") && !SUPABASE_ANON_KEY.includes("VOTRE");

// Nettoie l'URL : espaces, "/" final, ou "/rest/v1" collé par erreur
const URL_CLEAN = SUPABASE_URL.trim().replace(/\/(rest|auth)\/v1.*$/i, "").replace(/\/+$/, "");

export const sb = createClient(URL_CLEAN, SUPABASE_ANON_KEY.trim(), {
  auth: { persistSession: true, autoRefreshToken: true },
  realtime: { params: { eventsPerSecond: 10 } },
});

/* ---------- Session anonyme (identité du joueur sur cet appareil) ---------- */
export async function ensureSession() {
  const { data } = await sb.auth.getSession();
  if (data.session) return data.session;
  const { data: d, error } = await sb.auth.signInAnonymously();
  if (error) throw error;
  return d.session;
}

/* ---------- Messages d'erreur lisibles ---------- */
export function friendly(e) {
  const m = (e && e.message) || String(e);
  console.error("[poker]", e);
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(m))
    return `Impossible de joindre ${URL_CLEAN.replace(/^https?:\/\//, "")}. Vérifiez l’URL dans config.js, que le projet Supabase est actif, et votre réseau.`;
  if (/anonymous sign-ins are disabled/i.test(m))
    return "La connexion anonyme est désactivée dans Supabase (Authentication > Sign In / Providers).";
  return m;
}

/* ---------- Appel des fonctions serveur ---------- */
export async function rpc(name, args = {}) {
  await ensureSession();
  const { data, error } = await sb.rpc(name, args);
  if (error) throw new Error(friendly(error));
  return data;
}

/* ---------- Mémoire locale (secret admin, dernier tournoi) ---------- */
const KEY = "poker.v1";
function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
function write(o) {
  try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { /* stockage indisponible */ }
}
export function saveEntry(code, entry) {
  const s = read();
  s.t = s.t || {};
  s.t[code] = { ...(s.t[code] || {}), ...entry };
  s.last = code;
  write(s);
}
export const getEntry = (code) => (read().t || {})[code] || null;
export const getLast = () => read().last || null;
export function setLast(code) {
  const s = read();
  s.last = code;
  write(s);
}

/* ---------- Synchronisation temps réel + reconnexion automatique ----------
   - charge l'état complet depuis la base,
   - se réabonne aux changements (tournoi, joueurs, niveaux),
   - recharge tout au retour du réseau / de l'onglet, et toutes les 20 s par sécurité. */
export function watchTournament(tid, onData, onStatus = () => {}) {
  let stopped = false, channel = null, timer = null, retry = null;

  const load = async () => {
    clearTimeout(retry);
    try {
      await ensureSession();
      const [t, p, l] = await Promise.all([
        sb.from("tournaments").select("*").eq("id", tid).single(),
        sb.from("players").select("*").eq("tournament_id", tid).order("joined_at"),
        sb.from("blind_levels").select("*").eq("tournament_id", tid).order("level"),
      ]);
      const err = t.error || p.error || l.error;
      if (err) throw err;
      if (stopped) return;
      onData({ tournament: t.data, players: p.data, levels: l.data });
      onStatus(true);
    } catch (e) {
      if (stopped) return;
      onStatus(false);
      retry = setTimeout(load, 3000);
    }
  };

  const reload = () => {
    clearTimeout(timer);
    timer = setTimeout(load, 120);
  };

  const subscribe = () => {
    channel = sb.channel(`tournoi-${tid}-${Date.now()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "tournaments", filter: `id=eq.${tid}` }, reload)
      .on("postgres_changes", { event: "*", schema: "public", table: "players", filter: `tournament_id=eq.${tid}` }, reload)
      .on("postgres_changes", { event: "*", schema: "public", table: "blind_levels", filter: `tournament_id=eq.${tid}` }, reload)
      .subscribe((status) => {
        if (stopped) return;
        if (status === "SUBSCRIBED") load();
        else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(status)) onStatus(false);
      });
  };

  const wake = () => {
    if (stopped || document.visibilityState === "hidden") return;
    load();
    if (channel && channel.state !== "joined" && channel.state !== "joining") {
      sb.removeChannel(channel);
      subscribe();
    }
  };

  window.addEventListener("online", wake);
  document.addEventListener("visibilitychange", wake);
  const safety = setInterval(() => { if (!stopped) load(); }, 20000);

  load();
  subscribe();

  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    clearTimeout(retry);
    clearInterval(safety);
    window.removeEventListener("online", wake);
    document.removeEventListener("visibilitychange", wake);
    if (channel) sb.removeChannel(channel);
  };
  stop.reload = load;
  return stop;
}

/* ---------- Horloge serveur : décalage mesuré (meilleur aller-retour sur 4 essais) ---------- */
let clockOffset = 0;
export const serverNow = () => Date.now() + clockOffset;
// Les dates Postgres ont des microsecondes : on les ramène aux millisecondes (compatible Safari)
export const parseTs = (s) => Date.parse(String(s).replace(/(\.\d{3})\d+/, "$1"));
export async function syncClock(samples = 4) {
  let best = null;
  for (let i = 0; i < samples; i++) {
    const t0 = Date.now();
    const s = await rpc("get_server_time");
    const t1 = Date.now();
    const rtt = t1 - t0;
    const off = parseTs(s) + rtt / 2 - t1;
    if (!best || rtt < best.rtt) best = { rtt, off };
  }
  clockOffset = best.off;
}
