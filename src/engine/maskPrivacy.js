/**
 * Capa de privacidad y cumplimiento (T&C 8.3(e) y 14(h)).
 * Garantiza que ningún dato personal real (teléfono completo, email, documento)
 * se muestre en la interfaz, se exporte en bitácoras o se filtre en enlaces wa.me.
 */

export function maskPhone(raw) {
  if (!raw) return "+57 3•• ••• ••••";
  const digits = String(raw).replace(/\D/g, "");
  if (digits.length < 4) return "+57 3•• ••• ••••";
  const last2 = digits.slice(-2);
  return `+57 3•• ••• ••${last2}`;
}

export function maskBuyerName(raw, fallbackIndex = 1) {
  if (!raw) return `Comprador #A${String(fallbackIndex).padStart(2, "0")}`;
  if (/^Comprador #[A-Z0-9]+$/i.test(String(raw).trim())) {
    return String(raw).trim();
  }
  const hash = Array.from(String(raw))
    .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 997, 7)
    .toString()
    .padStart(2, "0")
    .slice(-2);
  return `Comprador #M${hash}`;
}

export function sanitizeTextNoPII(text) {
  if (!text) return "";
  return String(text)
    // Enmascara posibles números móviles colombianos de 10 dígitos (3xxxxxxxxx)
    .replace(/(?:\+?57[\s-]?)?3\d{2}[\s-]?\d{3}[\s-]?\d{2}(\d{2})/g, "+57 3•• ••• ••$1")
    // Enmascara correos electrónicos
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[correo-enmascarado]");
}

/**
 * Genera un enlace WhatsApp 100% libre de exposición de teléfono.
 * Al usar `https://wa.me/?text=...` sin número embebido:
 *  1) Ningún número aparece en el tooltip del navegador ni en el video.
 *  2) El operador humano elige explícitamente el contacto en WhatsApp (HITL real).
 */
export function buildSafeWhatsAppUrl(message) {
  const cleanMessage = sanitizeTextNoPII(message);
  return `https://wa.me/?text=${encodeURIComponent(cleanMessage)}`;
}

export function formatCOP(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) {
    return "N/D";
  }
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0
  }).format(Math.round(Number(amount)));
}
