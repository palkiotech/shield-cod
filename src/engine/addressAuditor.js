/**
 * Auditor Geográfico Colombiano (Pre-Despacho).
 * Evalúa la calidad estructural de la dirección (nunca a la persona)
 * y redacta la pregunta mínima para corregir antes de despachar.
 */

const VIA_REGEX = /\b(calle|cll?|carrera|cra?|kr|diagonal|diag|dg|transversal|transv|tv|avenida|av|circular|cir|manzana|mz|autopista|kilometro|km)\b/i;
const PLACA_REGEX = /#\s*\d+[a-z]?\s*[-–]?\s*\d+/i;
const COMPLEMENTO_REGEX = /\b(apto|apartamento|torre|bloque|interior|int|casa|piso|oficina|of|local|loc|bodega|lote|etapa)\b/i;
const CONJUNTO_SIN_UNIDAD_REGEX = /\b(conjunto|edificio|edif|unidad|torres|residencial|urbanizacion|urb|condominio)\b/i;
const REFERENCIA_VAGA_REGEX = /\b(frente a|cerca al?|al lado|detras|por la tienda|esquina|sin torre|falta apto)\b/i;

export function auditColombianAddress(order) {
  const address = String(order.addressMasked || order.direction || "").trim();
  const neighborhood = String(order.neighborhood || "").trim();
  const city = String(order.city || "tu ciudad").trim();
  const validation = String(order.addressValidation || "").trim();

  const issues = [];
  let penalty = 0;

  if (!VIA_REGEX.test(address)) {
    issues.push("Falta nomenclatura vial principal (Calle, Carrera, Av., Diagonal o Transversal)");
    penalty += 38;
  }

  if (!PLACA_REGEX.test(address)) {
    issues.push("Falta número de placa exacto (formato # XX-YY)");
    penalty += 30;
  }

  if (!neighborhood) {
    issues.push("Falta el nombre del barrio o sector");
    penalty += 22;
  }

  const mentionsBuilding = CONJUNTO_SIN_UNIDAD_REGEX.test(address);
  const hasUnit = COMPLEMENTO_REGEX.test(address);
  if (mentionsBuilding && !hasUnit) {
    issues.push("Menciona conjunto o edificio pero falta Torre / Apartamento / Interior");
    penalty += 28;
  }

  if (REFERENCIA_VAGA_REGEX.test(address)) {
    issues.push("Contiene referencia ambigua o incompleta que suele generar devolución");
    penalty += 18;
  }

  if (validation === "Failed validation") {
    issues.push("Marcada como 'Failed validation' en el filtro address_validation del MCP");
    penalty += 20;
  } else if (validation === "Manual validation") {
    issues.push("Marcada como 'Manual validation' en el filtro address_validation del MCP");
    penalty += 10;
  }

  const riskScore = Math.min(100, penalty);
  let riskLevel = "BAJO";
  let action = "LISTA_PARA_DESPACHO";
  if (riskScore >= 45) {
    riskLevel = "ALTO";
    action = "CORREGIR_ANTES_DE_DESPACHAR";
  } else if (riskScore >= 20) {
    riskLevel = "MEDIO";
    action = "CONFIRMAR_DATO_FALTANTE";
  }

  const missingShort = [];
  if (!VIA_REGEX.test(address) || !PLACA_REGEX.test(address)) missingShort.push("la nomenclatura exacta (Calle/Carrera y número)");
  if (!neighborhood) missingShort.push("el nombre del barrio");
  if (mentionsBuilding && !hasUnit) missingShort.push("el número de torre y apartamento o casa");

  const suggestedQuestion =
    issues.length === 0
      ? `¡Hola! Confirmamos tu pedido #${order.orderId} de ${order.productName} para ${city} (Barrio ${neighborhood}). ¿Confirmas que la dirección registrada está lista para entrega contra entrega?`
      : `¡Hola! Antes de despachar tu pedido #${order.orderId} (${order.productName}) hacia ${city}, queremos asegurar una entrega rápida sin retrasos. ¿Nos confirmas por favor ${missingShort.join(" y ") || "una referencia adicional de entrega"}? ¡Gracias!`;

  return {
    orderId: order.orderId,
    riskScore,
    riskLevel,
    action,
    issues,
    suggestedQuestion,
    engine: "Reglas Geográficas CO (Local)"
  };
}
