/* Garde l'écran allumé tant que le dashboard est affiché (API Screen Wake Lock).
   Le navigateur libère le verrou quand l'onglet est masqué : on le redemande au retour. */
const PREF = "poker.awake";
export const awakeEnabled = () => { try { return localStorage.getItem(PREF) !== "0"; } catch { return true; } };
export const setAwakeEnabled = (on) => { try { localStorage.setItem(PREF, on ? "1" : "0"); } catch { /* stockage indisponible */ } };

export function keepAwake() {
  let lock = null, stopped = false;

  const request = async () => {
    if (stopped || !awakeEnabled() || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    try {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => { lock = null; });
    } catch {
      lock = null; // refusé (économie d'énergie, navigateur ancien…) : on réessaiera au prochain geste
    }
  };
  const onVisible = () => { if (document.visibilityState === "visible" && !lock) request(); };
  const onTouch = () => { if (!lock) request(); }; // certains navigateurs exigent un geste de l'utilisateur

  document.addEventListener("visibilitychange", onVisible);
  document.addEventListener("pointerdown", onTouch);
  request();

  // Applique la préférence tout de suite (activation ou désactivation depuis les paramètres)
  const stop = () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisible);
    document.removeEventListener("pointerdown", onTouch);
    if (lock) lock.release().catch(() => {});
  };
  stop.sync = () => {
    if (awakeEnabled()) { if (!lock) request(); }
    else if (lock) { lock.release().catch(() => {}); lock = null; }
  };
  return stop;
}
