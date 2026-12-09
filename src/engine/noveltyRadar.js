import { buildSafeWhatsAppUrl, formatCOP } from "./maskPrivacy.js";

/**
 * Radar de Novedades en Tránsito + Doble Salida (WhatsApp seguro + Nota técnica).
 * Nota técnica confirmada por `create_order` en dropi-mcp v0.1.0:
 * hoy no existe endpoint de actualización de órdenes en el MCP, por lo que
 * Shield COD prepara la nota estructurada lista para copiar tras aprobación humana.
 */

export function evaluateNoveltyOrder(order) {
  const hoursLeft = Number(order.hoursLeftBeforeReturn ?? 24);
  const doubleFreightAtRisk = Number(order.shippingCost || 18000) * 2;
  const retailPrice = Number(order.retailPrice || 0);

  let urgency = "MEDIA";
  let urgencyRank = 2;
  if (hoursLeft <= 6) {
    urgency = "CRÍTICA";
    urgencyRank = 1;
  } else if (hoursLeft <= 12) {
    urgency = "ALTA";
    urgencyRank = 1.5;
  }

  // Score 0–100 priorizando menos horas restantes y mayor flete en riesgo
  const timeScore = Math.max(0, Math.min(70, ((24 - Math.min(24, hoursLeft)) / 24) * 70));
  const valueScore = Math.min(30, (doubleFreightAtRisk / 50000) * 30);
  const priorityScore = Math.round(timeScore + valueScore);

  const buyerMessage = buildBuyerRescueMessage(order);
  const technicalNote = buildTechnicalCarrierNote(order);
  const safeWhatsAppUrl = buildSafeWhatsAppUrl(buyerMessage);

  return {
    ...order,
    urgency,
    urgencyRank,
    priorityScore,
    doubleFreightAtRisk,
    doubleFreightFormatted: formatCOP(doubleFreightAtRisk),
    retailFormatted: formatCOP(retailPrice),
    buyerMessage,
    technicalNote,
    safeWhatsAppUrl
  };
}

function buildBuyerRescueMessage(order) {
  const reason = String(order.noveltyReason || "").toLowerCase();
  if (reason.includes("dirección") || reason.includes("apartamento") || reason.includes("portería")) {
    return `¡Hola! Te escribimos por tu pedido #${order.orderId} (${order.productName}) con ${order.carrier} en ${order.city}. La transportadora reportó que falta un dato de dirección para completar la entrega hoy. ¿Nos confirmas por favor el apartamento/torre o referencia exacta para programar el reintento de inmediato?`;
  }
  if (reason.includes("ausente") || reason.includes("cerrado")) {
    return `¡Hola! Tu pedido #${order.orderId} (${order.productName}) con ${order.carrier} visitó tu dirección en ${order.city} (${order.neighborhood}), pero no encontró quién recibiera. ¿En qué horario o persona autorizada podemos confirmar el nuevo intento de entrega contra entrega?`;
  }
  if (reason.includes("reagendar")) {
    return `¡Hola! Confirmamos la novedad de tu pedido #${order.orderId} (${order.productName}) con ${order.carrier}. Para asegurar tu entrega en la jornada de la tarde (2pm–6pm), ¿nos confirmas que habrá alguien disponible en ${order.neighborhood} con el valor contra entrega?`;
  }
  return `¡Hola! Tu pedido #${order.orderId} (${order.productName}) ya está en ${order.city} con ${order.carrier} y tenemos pocas horas antes de que regrese a bodega. ¿Nos confirmas si puedes recibirlo hoy o nos indicas una referencia adicional para coordinar el reintento?`;
}

function buildTechnicalCarrierNote(order) {
  return [
    `[GESTIÓN DE NOVEDAD — SHIELD COD / APROBACIÓN HUMANA]`,
    `Orden: ${order.orderId} | Transportadora: ${order.carrier} | Ciudad: ${order.city} (${order.neighborhood})`,
    `Estado reportado: ${order.carrierStatus} (Intento #${order.attempts})`,
    `Causa: ${order.noveltyReason}`,
    `Instrucción solicitada: Programar reintento prioritario antes del límite de retorno (${order.hoursLeftBeforeReturn} h restantes). Destinatario contactado vía canal directo para confirmar disponibilidad y referencia exacta.`,
    `Nota: Sin escritura automática vía MCP (endpoint de actualización no expuesto); gestión registrada bajo control humano.`
  ].join("\n");
}

export function rankNovelties(orders) {
  return orders
    .map(evaluateNoveltyOrder)
    .sort((a, b) => a.hoursLeftBeforeReturn - b.hoursLeftBeforeReturn || b.priorityScore - a.priorityScore);
}
