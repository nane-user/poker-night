/* Garde l'écran allumé tant que le dashboard est affiché (API Screen Wake Lock).
   Le navigateur libère le verrou quand l'onglet est masqué : on le redemande au retour. */
export function keepAwake() {
  let lock = null, stopped = false;

  const request = async () => {
    if (stopped || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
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

  return () => {
    stopped = true;
    document.removeEventListener("visibilitychange", onVisible);
    document.removeEventListener("pointerdown", onTouch);
    if (lock) lock.release().catch(() => {});
  };
}
