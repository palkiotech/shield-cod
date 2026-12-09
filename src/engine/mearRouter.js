/**
 * Smart Carrier Router — Margen Esperado Ajustado al Riesgo (MEAR).
 *
 * Fórmula oficial corregida (Plan v3):
 *   MEAR = P_e * (Precio - Costo_producto - Flete_ida - Comisiones)
 *        - (1 - P_e) * (Flete_ida + Flete_retorno)
 *
 * Cumplimiento get_customer_fingerprint_profile:
 *  - delivery_probability y return_probability NO suman 100 (el resto está en tránsito).
 *    Nunca inferir return = 100 - delivery.
 *  - Si ambas están en 0, se interpreta como "datos insuficientes todavía" (NO comprador riesgoso).
 *  - buyer_type y risk_label se muestran literales sin ramificar sobre sus textos.
 */

// Probabilidad de entrega por ciudad/transportadora: SUPUESTO DECLARADO, NO es dato del MCP.
// La cuenta es nueva y no tiene historial. Cuando haya órdenes, se reemplaza por la
// efectividad real de la cuenta (prompt oficial `analyze_sales`: ENTREGADO vs DEVOLUCION EXITOSA).
// Los fletes y la disponibilidad de cada transportadora SÍ son reales (quote_shipping).
export const PE_SOURCE_LABEL = "Supuesto por ciudad/transportadora (cuenta sin historial)";
export const CARRIER_BASE_PE = {
  BOGOTA: { VELOCES: 0.84, DOMINA: 0.82, ENVIA: 0.81, COORDINADORA: 0.80, TCC: 0.79, INTERRAPIDISIMO: 0.76 },
  MEDELLIN: { VELOCES: 0.82, ENVIA: 0.81, TCC: 0.79, DOMINA: 0.78, COORDINADORA: 0.77, INTERRAPIDISIMO: 0.74 },
  CALI: { VELOCES: 0.80, ENVIA: 0.79, TCC: 0.77, DOMINA: 0.76, COORDINADORA: 0.75, INTERRAPIDISIMO: 0.73 },
  BARRANQUILLA: { ENVIA: 0.78, TCC: 0.76, DOMINA: 0.74, COORDINADORA: 0.74, INTERRAPIDISIMO: 0.72 },
  BUCARAMANGA: { ENVIA: 0.80, TCC: 0.78, DOMINA: 0.77, COORDINADORA: 0.76, INTERRAPIDISIMO: 0.74 }
};

export function interpretFingerprint(fp) {
  if (!fp) {
    return {
      hasSignal: false,
      inTransitPct: null,
      summary: "Sin consulta de huella digital",
      buyerTypeLiteral: "N/D",
      riskLabelLiteral: "N/D"
    };
  }
  const del = Number(fp.delivery_probability || 0);
  const ret = Number(fp.return_probability || 0);
  const isSimulated = /SIMULADO/i.test(String(fp.source || ""));
  if (del === 0 && ret === 0) {
    return {
      hasSignal: false,
      isSimulated,
      inTransitPct: null,
      summary: "Sin datos suficientes en ventana (0/0 no implica comprador riesgoso)",
      buyerTypeLiteral: fp.buyer_type || "Sin registro",
      riskLabelLiteral: fp.risk_label || "Sin datos suficientes"
    };
  }
  const inTransitPct = Math.max(0, Math.round((100 - del - ret) * 10) / 10);
  return {
    hasSignal: true,
    isSimulated,
    deliveryProb: del / 100,
    returnProb: ret / 100,
    inTransitPct,
    summary: `Entrega ${del}% · Devolución ${ret}% · En tránsito ${inTransitPct}%`,
    buyerTypeLiteral: fp.buyer_type || "N/D",
    riskLabelLiteral: fp.risk_label || "N/D"
  };
}

export function evaluateCarriersMEAR(order, quoteEntry, options = {}) {
  const commissionRate = options.commissionRate ?? 0.03; // 3% recaudo/plataforma estimado (supuesto declarado)
  const returnFreightRatio = options.returnFreightRatio ?? 1.0; // Flete retorno ≈ 100% del flete ida (supuesto conservador)
  const addressPenalty = options.addressRiskLevel === "ALTO" ? 0.12 : options.addressRiskLevel === "MEDIO" ? 0.05 : 0;

  const cityKey = String(order.city || "BOGOTA").toUpperCase();
  const cityTable = CARRIER_BASE_PE[cityKey] || {};
  const fpInfo = interpretFingerprint(order.fingerprint);

  const retailPrice = Number(order.retailPrice || quoteEntry?.retail_price || 0);
  const supplierCost = Number(order.supplierCost || quoteEntry?.supplier_cost || 0);
  const commissions = retailPrice * commissionRate;

  const carriers = (quoteEntry?.carriers || []).map((c) => {
    if (c.shipping_cost === null || c.shipping_cost === undefined || c.error) {
      return {
        carrier: c.carrier,
        available: false,
        shippingCost: null,
        insurance: c.insurance || 0,
        trajectory: c.trajectory || "",
        error: c.error || "No disponible",
        pEntrega: null,
        netMarginIfDelivered: null,
        lossIfReturned: null,
        mear: null
      };
    }

    const baseCarrierPe = cityTable[c.carrier] ?? 0.75;
    // Combina tasa base de la transportadora en la ciudad con señal oficial si existe (sin penalizar 0/0)
    let rawPe = fpInfo.hasSignal
      ? 0.55 * baseCarrierPe + 0.45 * fpInfo.deliveryProb
      : baseCarrierPe;

    // Penalización estructural de dirección (antes de ser corregida)
    const pEntrega = Math.max(0.35, Math.min(0.95, rawPe - addressPenalty));
    const fleteIda = Number(c.shipping_cost);
    const fleteRetorno = fleteIda * returnFreightRatio;

    const netMarginIfDelivered = retailPrice - supplierCost - fleteIda - commissions;
    const lossIfReturned = fleteIda + fleteRetorno;
    const mear = pEntrega * netMarginIfDelivered - (1 - pEntrega) * lossIfReturned;

    return {
      carrier: c.carrier,
      available: true,
      shippingCost: fleteIda,
      insurance: c.insurance || 0,
      trajectory: c.trajectory || "ESTÁNDAR",
      error: null,
      pEntrega,
      netMarginIfDelivered,
      lossIfReturned,
      mear
    };
  });

  const available = carriers.filter((c) => c.available).sort((a, b) => b.mear - a.mear);
  const unavailable = carriers.filter((c) => !c.available);
  const recommended = available[0] || null;
  const baseline = available.find((c) => c.carrier === order.defaultCarrier) || available[available.length - 1] || null;

  const mearDelta = recommended && baseline ? recommended.mear - baseline.mear : 0;
  const peDeltaPp = recommended && baseline ? (recommended.pEntrega - baseline.pEntrega) * 100 : 0;
  const negativeMarginAlert = recommended ? recommended.mear <= 0 : true;

  return {
    orderId: order.orderId,
    city: cityKey,
    retailPrice,
    supplierCost,
    commissions,
    fingerprintInfo: fpInfo,
    recommended,
    baseline,
    mearDelta,
    peDeltaPp,
    negativeMarginAlert,
    rankedCarriers: [...available, ...unavailable]
  };
}

/**
 * Ganancia esperada para un precio dado (misma fórmula MEAR, con precio variable).
 * Supuestos declarados: la probabilidad de entrega se mantiene al ajustar precio/combo,
 * el flete se mantiene igual en el combo (se recomienda re-cotizar con quote_shipping).
 */
export function expectedProfitAt({ price, cost, shipping, pe, commissionRate = 0.03, returnRatio = 1 }) {
  const loss = shipping * (1 + returnRatio);
  return pe * (price - cost - shipping - price * commissionRate) - (1 - pe) * loss;
}

/**
 * Soluciones concretas cuando el pedido pierde dinero (ganancia esperada <= 0).
 * 1) Precio mínimo de equilibrio y precio sugerido (margen objetivo sobre la venta)
 * 2) Combo: mínimo de unidades para que el flete se diluya
 * 3) Pago anticipado (sin riesgo de devolución ni comisión contra entrega)
 */
export function suggestFixes(order, rec, options = {}) {
  if (!rec) return null;
  const commissionRate = options.commissionRate ?? 0.03;
  const targetMargin = options.targetMargin ?? 0.10;
  const pe = rec.pEntrega;
  const shipping = rec.shippingCost;
  const cost = Number(order.supplierCost || 0);
  const price = Number(order.retailPrice || 0);
  const loss = shipping * 2;
  const k = pe * (cost + shipping) + (1 - pe) * loss;
  const unitNet = pe * (1 - commissionRate);

  const breakEvenPrice = unitNet > 0 ? Math.ceil(k / unitNet / 100) * 100 : null;
  const denom = unitNet - targetMargin;
  const rawSuggested = denom > 0 ? k / denom : breakEvenPrice;
  const suggestedPrice = rawSuggested ? Math.ceil(rawSuggested / 1000) * 1000 : null;
  const profitAtSuggested = suggestedPrice
    ? expectedProfitAt({ price: suggestedPrice, cost, shipping, pe, commissionRate })
    : null;

  let combo = null;
  for (let units = 2; units <= 6; units++) {
    const comboPrice = price * units;
    const comboCost = cost * units;
    const profit = expectedProfitAt({ price: comboPrice, cost: comboCost, shipping, pe, commissionRate });
    if (profit > comboPrice * 0.05) {
      combo = { units, price: comboPrice, cost: comboCost, profit };
      break;
    }
  }

  const prepayProfit = price - cost - shipping;

  return {
    carrier: rec.carrier,
    breakEvenPrice,
    suggestedPrice,
    priceIncrease: suggestedPrice ? suggestedPrice - price : null,
    priceIncreasePct: suggestedPrice && price ? ((suggestedPrice - price) / price) * 100 : null,
    profitAtSuggested,
    combo,
    prepayProfit,
    currentProfit: rec.mear
  };
}
