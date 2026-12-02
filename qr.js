/* QR code en SVG, généré dans le navigateur (aucune donnée envoyée). Chargé à la demande :
   si la bibliothèque est indisponible, l'application continue de fonctionner sans QR code. */
const cache = new Map();

export async function qrSvg(text) {
  if (cache.has(text)) return cache.get(text);
  try {
    const mod = await import("https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm");
    const QR = mod.default || mod;
    const svg = await QR.toString(text, {
      type: "svg", margin: 1, errorCorrectionLevel: "M",
      color: { dark: "#000000", light: "#ffffff" },
    });
    cache.set(text, svg);
    return svg;
  } catch {
    return null;
  }
}
