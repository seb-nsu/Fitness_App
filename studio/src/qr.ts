import QRCode from "qrcode";

// QR code for the package link (Konzept-v3 3.3): only while it stays easy to scan from a screen.
// Larger packages get the link only.

/** Largest QR version that the phone camera still reads reliably from a monitor. */
export const MAX_QR_VERSION = 25;

export type QrPlan = { ok: true; version: number; size: number; modules: Uint8Array } | { ok: false; version?: number; reason: string };

export function planQr(text: string, maxVersion = MAX_QR_VERSION): QrPlan {
  let qr: QRCode.QRCode;
  try {
    qr = QRCode.create(text, { errorCorrectionLevel: "L" });
  } catch {
    return { ok: false, reason: "Paket ist zu groß für einen QR-Code." };
  }
  if (qr.version > maxVersion)
    return { ok: false, version: qr.version, reason: `QR-Code wäre Version ${qr.version} und vom Bildschirm schwer zu scannen. Bitte den Link verwenden.` };
  return { ok: true, version: qr.version, size: qr.modules.size, modules: qr.modules.data };
}

/** Screen size of one module in CSS pixels. */
const MODULE_CSS_PX = 4;

/** Draws the code on a canvas (no data: URL needed, the CSP allows only own images). Every module gets the same whole number of screen pixels: uneven ones are hard to scan. */
export function drawQr(canvas: HTMLCanvasElement, plan: Extract<QrPlan, { ok: true }>, ratio = window.devicePixelRatio || 1): void {
  const scale = Math.max(1, Math.round(MODULE_CSS_PX * ratio));
  const quiet = 4;
  const px = (plan.size + quiet * 2) * scale;
  canvas.width = px;
  canvas.height = px;
  canvas.style.width = `${px / ratio}px`;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, px, px);
  ctx.fillStyle = "#000";
  for (let y = 0; y < plan.size; y++)
    for (let x = 0; x < plan.size; x++) if (plan.modules[y * plan.size + x]) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
}
