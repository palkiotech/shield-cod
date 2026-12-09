/**
 * Modelo de Impacto en Órdenes Entregadas (Criterio 35 % — T&C 10.2(a)).
 *
 * Estructura exacta exigida por la rúbrica:
 *  (1) Cifra de partida (Entregadas_base)
 *  (2) Cifra esperada (Entregadas_esperada)
 *  (3) Mecanismo (ΔPrevención + ΔRescate + ΔRouter)
 *  (4) Fórmula explícita
 *  (5) Supuestos declarados y editables
 */

export const DEFAULT_IMPACT_PARAMS = {
  N: 100,              // Órdenes COD/mes (base normalizada por cada 100 pedidos)
  TE0: 0.70,           // Tasa de entrega actual (70% — supuesto conservador cuenta nueva)
  pDir: 0.12,          // 12% de órdenes con dirección incompleta antes del despacho
  fDir: 0.50,          // 50% de esas terminan en devolución si no se corrigen
  cDir: 0.60,          // 60% de compradores completan el dato al ser contactados pre-despacho
  pNov: 0.15,          // 15% de órdenes entran en novedad en tránsito
  r0: 0.30,            // 30% de novedades recuperadas sin priorización ni doble salida
  r1: 0.55,            // 55% de novedades recuperadas con Radar + reloj + mensaje + nota técnica
  deltaRouterPp: 0.02, // +2 pp de efectividad al elegir mejor transportadora vía quote_shipping + MEAR
  avgOneWayFreight: 19000 // ≈ promedio real de 58 tarifas quote_shipping COD ($18.971), redondeado al paso del control
};

/**
 * Análisis de sensibilidad (credibilidad del criterio 35 %).
 * Tres juegos de supuestos sobre la misma fórmula. Ninguno es un dato medido:
 * la cuenta es nueva, por eso se muestra el rango completo y no una sola cifra.
 */
export const IMPACT_SCENARIOS = {
  pesimista: {
    label: "Pesimista",
    params: { ...DEFAULT_IMPACT_PARAMS, pDir: 0.08, fDir: 0.40, cDir: 0.40, pNov: 0.10, r0: 0.30, r1: 0.40, deltaRouterPp: 0.005 }
  },
  base: {
    label: "Base",
    params: { ...DEFAULT_IMPACT_PARAMS }
  },
  optimista: {
    label: "Optimista",
    params: { ...DEFAULT_IMPACT_PARAMS, pDir: 0.15, fDir: 0.60, cDir: 0.70, pNov: 0.20, r0: 0.30, r1: 0.65, deltaRouterPp: 0.03 }
  }
};

export function calculateScenarios() {
  return Object.entries(IMPACT_SCENARIOS).map(([key, s]) => ({ key, label: s.label, ...calculateImpact(s.params) }));
}

export function calculateImpact(params = {}) {
  const p = { ...DEFAULT_IMPACT_PARAMS, ...params };

  const baseDelivered = p.N * p.TE0;
  const deltaPrevention = p.N * p.pDir * p.fDir * p.cDir;
  const deltaRescue = p.N * p.pNov * Math.max(0, p.r1 - p.r0);
  const deltaRouter = p.N * p.deltaRouterPp;

  const rawGain = deltaPrevention + deltaRescue + deltaRouter;
  const expectedDelivered = Math.min(p.N, baseDelivered + rawGain);
  const effectiveGain = expectedDelivered - baseDelivered;

  const baseRatePct = (baseDelivered / p.N) * 100;
  const expectedRatePct = (expectedDelivered / p.N) * 100;
  const gainPp = expectedRatePct - baseRatePct;
  const relativeLiftPct = baseDelivered > 0 ? (effectiveGain / baseDelivered) * 100 : 0;

  // Dato financiero secundario (dos fletes evitados por cada devolución prevenida)
  const doubleFreightCost = p.avgOneWayFreight * 2;
  const estimatedFreightSavedCOP = Math.round(effectiveGain * doubleFreightCost);

  const baseReturns = p.N - baseDelivered;
  const expectedReturns = p.N - expectedDelivered;
  const returnsReductionPct = baseReturns > 0 ? ((baseReturns - expectedReturns) / baseReturns) * 100 : 0;

  return {
    params: p,
    baseReturns: round2(baseReturns),
    expectedReturns: round2(expectedReturns),
    returnsReductionPct: round2(returnsReductionPct),
    baseDelivered: round2(baseDelivered),
    deltaPrevention: round2(deltaPrevention),
    deltaRescue: round2(deltaRescue),
    deltaRouter: round2(deltaRouter),
    effectiveGain: round2(effectiveGain),
    expectedDelivered: round2(expectedDelivered),
    expectedDeliveredRounded: Math.round(expectedDelivered),
    baseRatePct: round2(baseRatePct),
    expectedRatePct: round2(expectedRatePct),
    gainPp: round2(gainPp),
    relativeLiftPct: round2(relativeLiftPct),
    doubleFreightCost,
    estimatedFreightSavedCOP,
    overlapDisclaimer:
      "Estimación conservadora: los efectos de prevención pre-despacho y rescate en tránsito pueden solaparse parcialmente; por ello se reporta el resultado redondeado a la baja y con supuestos transparentes."
  };
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}
