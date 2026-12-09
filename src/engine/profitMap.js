import { evaluateCarriersMEAR, suggestFixes } from "./mearRouter.js";

/**
 * Mapa de Rentabilidad COD (producto × ciudad).
 *
 * Usa SOLO cotizaciones reales de quote_shipping (cash_on_delivery=true).
 * Una celda sin cotización NO se estima: se marca como "Sin cotizar" y se
 * ofrece el prompt para cotizarla con el MCP. Así nada del mapa es inventado.
 *
 * Datos reales en cada celda: flete por transportadora, transportadoras que
 * rechazan o no ofrecen contraentrega y su motivo literal, precio y costo.
 * Supuestos (declarados en la UI): probabilidad de entrega por transportadora,
 * comisión de recaudo (3 %) y flete de retorno = flete de ida.
 */

export const MAP_VERDICT = {
  RENTABLE: { key: "RENTABLE", label: "Rentable", badge: "badge-real", sev: "ok" },
  MARGEN_BAJO: { key: "MARGEN_BAJO", label: "Margen bajo", badge: "badge-warn", sev: "warn" },
  PIERDE: { key: "PIERDE", label: "Pierde dinero", badge: "badge-high", sev: "high" },
  SIN_COD: { key: "SIN_COD", label: "Sin contraentrega", badge: "badge-high", sev: "high" },
  SIN_COTIZAR: { key: "SIN_COTIZAR", label: "Sin cotizar", badge: "badge-sim", sev: "none" }
};

const LOW_MARGIN_RATIO = 0.1; // ganancia esperada < 10 % del precio de venta

export function findQuote(realQuotes, cityName, product) {
  const entries = Object.values(realQuotes || {}).filter(
    (q) => String(q.city).toUpperCase() === String(cityName).toUpperCase() && Number(q.product_id) === Number(product.id)
  );
  if (!entries.length) return null;
  return entries.find((q) => Number(q.retail_price) === Number(product.retail_price)) || entries[0];
}

export function evaluateRoute(quote, product) {
  const order = {
    orderId: `MAPA-${product.id}-${quote.city}`,
    city: quote.city,
    retailPrice: Number(quote.retail_price ?? product.retail_price),
    supplierCost: Number(quote.supplier_cost ?? product.supplier_cost),
    defaultCarrier: null,
    fingerprint: null
  };
  const mear = evaluateCarriersMEAR(order, quote, { addressRiskLevel: "BAJO" });
  const available = mear.rankedCarriers.filter((c) => c.available);
  const rejected = mear.rankedCarriers.filter((c) => !c.available);
  const cheapest = available.length ? available.reduce((a, b) => (a.shippingCost <= b.shippingCost ? a : b)) : null;

  let verdict = MAP_VERDICT.RENTABLE;
  if (!available.length) verdict = MAP_VERDICT.SIN_COD;
  else if (mear.recommended.mear <= 0) verdict = MAP_VERDICT.PIERDE;
  else if (mear.recommended.mear < order.retailPrice * LOW_MARGIN_RATIO) verdict = MAP_VERDICT.MARGEN_BAJO;

  const fixes = verdict === MAP_VERDICT.PIERDE ? suggestFixes(order, mear.recommended) : null;
  // Margen si se entrega con la tarifa real más barata, SIN supuestos (precio − costo − flete real).
  const realMarginIfDelivered = cheapest ? order.retailPrice - order.supplierCost - cheapest.shippingCost : null;

  return {
    order,
    quote,
    mear,
    verdict,
    fixes,
    cheapest,
    realMarginIfDelivered,
    availableCount: available.length,
    totalCarriers: mear.rankedCarriers.length,
    rejected
  };
}

export function buildProfitMap(snapshot) {
  const products = snapshot?.products || [];
  const cities = snapshot?.cities || [];
  const realQuotes = snapshot?.real_quotes || {};

  const rows = products.map((product) => ({
    product,
    cells: cities.map((city) => {
      const quote = findQuote(realQuotes, city.name, product);
      if (!quote) return { city, product, verdict: MAP_VERDICT.SIN_COTIZAR, route: null };
      const route = evaluateRoute(quote, product);
      return { city, product, verdict: route.verdict, route };
    })
  }));

  const all = rows.flatMap((r) => r.cells);
  const quoted = all.filter((c) => c.route);
  const count = (v) => quoted.filter((c) => c.verdict === v).length;

  return {
    rows,
    cities,
    summary: {
      totalRoutes: all.length,
      quotedRoutes: quoted.length,
      pendingRoutes: all.length - quoted.length,
      rentable: count(MAP_VERDICT.RENTABLE),
      lowMargin: count(MAP_VERDICT.MARGEN_BAJO),
      loses: count(MAP_VERDICT.PIERDE),
      noCod: count(MAP_VERDICT.SIN_COD),
      carrierRejections: quoted.reduce((s, c) => s + c.route.rejected.length, 0)
    },
    pending: all.filter((c) => !c.route).map((c) => ({ city: c.city, product: c.product }))
  };
}

/** Prompt listo para que Claude (conectado al MCP) cotice SOLO las rutas pendientes. */
export function buildPendingQuotesPrompt(map) {
  const lines = map.pending.map(
    (p) =>
      `- ${p.product.name} (product_id ${p.product.id}, precio ${p.product.retail_price}, costo ${p.product.supplier_cost}) → ${p.city.name} (cod_dane ${p.city.cod_dane})`
  );
  return [
    "Usa el MCP de Dropi SOLO en modo lectura (nunca create_order).",
    "Para cada ruta de la lista, llama quote_shipping con cash_on_delivery=true y devuelve TODAS las transportadoras, incluidas las que fallan con su mensaje de error literal.",
    "",
    "Rutas pendientes:",
    ...lines,
    "",
    "Responde SOLO con un JSON válido con esta forma exacta (sin datos de compradores):",
    '{"real_quotes":{"<CIUDAD>_<product_id>_<precio>":{"city":"<CIUDAD>","cod_dane":"<cod_dane>","product_id":0,"retail_price":0,"supplier_cost":0,"cash_on_delivery":true,"carriers":[{"carrier":"<NOMBRE>","shipping_cost":0,"insurance":null,"trajectory":"<TRAYECTO>","error":null}]}}}',
    "Si una transportadora no cotiza, usa shipping_cost null y copia el mensaje en error."
  ].join("\n");
}
