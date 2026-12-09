import { auditColombianAddress } from "./engine/addressAuditor.js";
import { evaluateCarriersMEAR, suggestFixes } from "./engine/mearRouter.js";
import { rankNovelties } from "./engine/noveltyRadar.js";
import { calculateImpact, DEFAULT_IMPACT_PARAMS } from "./engine/impactModel.js";
import {
  buildSafeWhatsAppUrl,
  formatCOP,
  maskBuyerName,
  maskPhone,
  sanitizeTextNoPII
} from "./engine/maskPrivacy.js";
import { loadAiConfig, runSmartAddressAudit, saveAiConfig } from "./ai/providerAdapter.js";

const state = {
  quotes: null,
  preDispatchOrders: [],
  noveltyOrders: [],
  selectedOrderId: null,
  auditCache: new Map(),
  approvedDecisions: new Map(),
  noveltyTabState: new Map(), // orderId -> 'buyer' | 'carrier'
  hitlLog: [],
  impactParams: { ...DEFAULT_IMPACT_PARAMS },
  aiConfig: loadAiConfig(),
  pendingHitl: null
};

async function init() {
  const [quotesResp, ordersResp] = await Promise.all([
    fetch("./src/data/realQuotesSnapshot.json"),
    fetch("./src/data/anchoredOrdersDemo.json")
  ]);
  state.quotes = await quotesResp.json();
  const demo = await ordersResp.json();

  state.preDispatchOrders = demo.preDispatchOrders || [];
  state.noveltyOrders = demo.noveltyOrders || [];
  state.selectedOrderId = state.preDispatchOrders[0]?.orderId || null;

  for (const order of state.preDispatchOrders) {
    state.auditCache.set(order.orderId, auditColombianAddress(order));
  }

  bindNavigation();
  bindAiModal();
  bindHitlModal();
  bindAuditExport();
  bindMcpImporter();
  renderImpactSliders();

  updateEngineBadge();
  renderAll();
}

function renderAll() {
  renderKpis();
  renderPreDispatchList();
  renderPreDispatchDetail();
  renderNovelties();
  renderImpactResults();
  renderAuditLog();
}

function renderKpis() {
  const impact = calculateImpact(state.impactParams);
  document.getElementById("kpi-impact-headline").textContent =
    `${Math.round(impact.baseDelivered)} → ${impact.expectedDeliveredRounded}`;
  document.getElementById("kpi-impact-delta").textContent =
    `+${impact.effectiveGain} / ${impact.params.N}`;

  let riskyCount = 0;
  for (const o of state.preDispatchOrders) {
    const audit = state.auditCache.get(o.orderId) || auditColombianAddress(o);
    const mear = evaluateCarriersMEAR(o, state.quotes.real_quotes[o.quoteKey], {
      addressRiskLevel: audit.riskLevel
    });
    if (audit.riskLevel !== "BAJO" || mear.negativeMarginAlert) riskyCount++;
  }

  const rankedNovs = rankNovelties(state.noveltyOrders);
  const totalDoubleFreight = rankedNovs.reduce((sum, n) => sum + n.doubleFreightAtRisk, 0);
  const totalToReview = riskyCount + rankedNovs.length;
  document.getElementById("kpi-review-headline").textContent = `${totalToReview} pedidos`;
  document.getElementById("kpi-novelties-risk").textContent = `${formatCOP(totalDoubleFreight)} en fletes en riesgo`;
  document.getElementById("kpi-review-caption").textContent =
    `${riskyCount} con alerta antes de enviar · ${rankedNovs.length} con novedad por vencer`;

  const totalProtected = state.hitlLog
    .filter((x) => x.decision === "APROBADO" || x.decision === "DETENIDO")
    .reduce((sum, x) => sum + Number(x.protectedCOP || 0), 0);
  document.getElementById("kpi-hitl-count").textContent = String(state.hitlLog.length);
  document.getElementById("kpi-hitl-saved").textContent = `${formatCOP(totalProtected)} protegido`;

  document.getElementById("count-predispatch").textContent = String(state.preDispatchOrders.length);
  document.getElementById("count-novelties").textContent = String(state.noveltyOrders.length);
  document.getElementById("count-audit").textContent = String(state.hitlLog.length);
}

/* ==================== 1. ANTES DE ENVIAR ==================== */

function renderPreDispatchList() {
  const listEl = document.getElementById("predispatch-list");
  listEl.innerHTML = "";

  for (const order of state.preDispatchOrders) {
    const audit = state.auditCache.get(order.orderId) || auditColombianAddress(order);
    const quoteEntry = state.quotes.real_quotes[order.quoteKey];
    const mear = evaluateCarriersMEAR(order, quoteEntry, { addressRiskLevel: audit.riskLevel });
    const decision = state.approvedDecisions.get(order.orderId);

    let badgeClass = "badge-real";
    let sev = "sev-ok";
    let badgeLabel = "Lista para enviar";
    if (mear.negativeMarginAlert) {
      badgeClass = "badge-high";
      sev = "sev-high";
      badgeLabel = "Margen negativo";
    } else if (audit.riskLevel === "ALTO") {
      badgeClass = "badge-high";
      sev = "sev-high";
      badgeLabel = "Falta dato en dirección";
    } else if (audit.riskLevel === "MEDIO") {
      badgeClass = "badge-warn";
      sev = "sev-med";
      badgeLabel = "Confirmar dirección";
    }

    const btn = document.createElement("button");
    btn.className = `order-item ${sev} ${order.orderId === state.selectedOrderId ? "is-selected" : ""}`;
    btn.innerHTML = `
      <div class="order-item-top">
        <span class="order-city">${escapeHtml(order.city)} · <span class="mono small">${escapeHtml(order.orderId)}</span></span>
        <span class="badge ${badgeClass}">${badgeLabel}</span>
      </div>
      <div class="order-prod">${escapeHtml(order.productName)} · <strong>${formatCOP(order.retailPrice)}</strong></div>
      <div class="order-meta">
        <span>${escapeHtml(order.buyerAlias)}</span>
        <span>${decision ? `✓ ${decision.decision}` : mear.recommended ? `Mejor: ${mear.recommended.carrier}` : "Revisar"}</span>
      </div>
    `;
    btn.addEventListener("click", () => {
      state.selectedOrderId = order.orderId;
      renderPreDispatchList();
      renderPreDispatchDetail();
    });
    listEl.appendChild(btn);
  }
}

function renderPreDispatchDetail() {
  const detailEl = document.getElementById("predispatch-detail");
  const order = state.preDispatchOrders.find((o) => o.orderId === state.selectedOrderId);
  if (!order) {
    detailEl.innerHTML = `<p class="muted">Selecciona un pedido de la izquierda para revisarlo.</p>`;
    return;
  }

  const audit = state.auditCache.get(order.orderId) || auditColombianAddress(order);
  const quoteEntry = state.quotes.real_quotes[order.quoteKey];
  const mear = evaluateCarriersMEAR(order, quoteEntry, { addressRiskLevel: audit.riskLevel });
  const decision = state.approvedDecisions.get(order.orderId);
  const currentMessage = decision?.editedText || audit.suggestedQuestion;
  const waUrl = buildSafeWhatsAppUrl(currentMessage);
  const blocked = mear.negativeMarginAlert;
  const fixes = blocked ? suggestFixes(order, mear.recommended) : null;

  const carrierRows = mear.rankedCarriers
    .map((c) => {
      const isRec = mear.recommended && c.carrier === mear.recommended.carrier;
      if (!c.available) {
        return `
          <tr class="is-unavailable">
            <td class="mono">${escapeHtml(c.carrier)}</td>
            <td colspan="4" class="small">${escapeHtml(c.error)}</td>
          </tr>
        `;
      }
      return `
        <tr class="${isRec ? "is-recommended" : ""}">
          <td class="mono"><strong>${escapeHtml(c.carrier)}</strong> ${isRec ? '<span class="badge badge-brand">Recomendada</span>' : ""}</td>
          <td class="mono">${formatCOP(c.shippingCost)}</td>
          <td class="mono">${Math.round(c.pEntrega * 100)}%</td>
          <td class="mono">${formatCOP(c.lossIfReturned)}</td>
          <td class="mono"><strong>${formatCOP(c.mear)}</strong></td>
        </tr>
      `;
    })
    .join("");

  detailEl.innerHTML = `
    <div class="panel-head">
      <div>
        <span class="eyebrow">${escapeHtml(order.orderId)} · ${escapeHtml(order.buyerAlias)} (${escapeHtml(order.maskedPhone)})</span>
        <h2>${escapeHtml(order.productName)} → ${escapeHtml(order.city)}</h2>
        <p class="muted">
          Venta: <strong class="mono">${formatCOP(order.retailPrice)}</strong>${order.original ? ` <span class="badge badge-brand">Ajustado (antes ${formatCOP(order.original.retailPrice)})</span>` : ""} · Costo producto: <strong class="mono">${formatCOP(order.supplierCost)}</strong> · Validación MCP: <code>${escapeHtml(order.addressValidation)}</code>
        </p>
      </div>
      <button class="btn-ghost" id="btn-run-ai-audit">Re-auditar con IA (${escapeHtml(state.aiConfig.provider.toUpperCase())})</button>
    </div>

    ${
      mear.negativeMarginAlert
        ? renderLossBlock(order, mear, fixes)
        : ""
    }

    <div class="step-stack">
      <!-- PASO 1: DIRECCIÓN -->
      <div class="step-card">
        <div class="step-head">
          <h3 class="step-title"><span class="step-num">1</span> ¿Cómo está la dirección?</h3>
          <span class="badge ${audit.riskLevel === "ALTO" ? "badge-high" : audit.riskLevel === "MEDIO" ? "badge-warn" : "badge-real"}">
            ${audit.riskLevel === "ALTO" ? "Corregir antes de enviar" : audit.riskLevel === "MEDIO" ? "Confirmar dato" : "Dirección completa"}
          </span>
        </div>
        <div class="muted small">
          <strong>Dirección (enmascarada):</strong> ${escapeHtml(order.addressMasked)} · <strong>Barrio:</strong> ${escapeHtml(order.neighborhood || "Sin barrio")}
        </div>
        ${
          audit.issues.length
            ? `<ul class="issue-list">${audit.issues.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`
            : `<p class="muted small" style="color:var(--ok-text)">✓ Tiene nomenclatura, barrio y complemento claros para entrega contra entrega.</p>`
        }
        <div class="message-box">
          <div class="eyebrow">Mensaje sugerido para el comprador (${escapeHtml(audit.engine)})</div>
          <div>${escapeHtml(currentMessage)}</div>
        </div>
      </div>

      <!-- PASO 2: TRANSPORTADORA -->
      <div class="step-card highlight-brand">
        <div class="step-head">
          <h3 class="step-title"><span class="step-num">2</span> ¿Cuál transportadora conviene más?</h3>
          <span class="badge badge-real">Tarifas reales quote_shipping</span>
        </div>

        ${
          mear.recommended
            ? `<div class="winner-summary">
                <div>
                  <div class="eyebrow" style="margin-bottom:2px">Mejor opción por entregas y ganancia esperada</div>
                  <div class="winner-name">Te conviene ${escapeHtml(mear.recommended.carrier)}</div>
                  <div class="muted small">
                    vs. ${escapeHtml(mear.baseline?.carrier || "alternativa")}: <strong>${mear.mearDelta >= 0 ? "+" : ""}${formatCOP(mear.mearDelta)}</strong> en ganancia esperada (${mear.peDeltaPp >= 0 ? "+" : ""}${mear.peDeltaPp.toFixed(1)} pp de entrega).
                  </div>
                </div>
                <div class="winner-metrics mono">
                  <div><span class="eyebrow" style="display:block;margin:0">Flete real</span><strong>${formatCOP(mear.recommended.shippingCost)}</strong></div>
                  <div><span class="eyebrow" style="display:block;margin:0">Prob. entrega</span><strong>${Math.round(mear.recommended.pEntrega * 100)}%</strong></div>
                  <div><span class="eyebrow" style="display:block;margin:0">Ganancia esperada</span><strong>${formatCOP(mear.recommended.mear)}</strong></div>
                </div>
              </div>`
            : `<p class="muted">Ninguna transportadora cotizó para esta ruta.</p>`
        }

        <div class="muted small" style="margin-top:10px">
          <strong>Huella oficial (<code>get_customer_fingerprint_profile</code>):</strong>
          ${escapeHtml(mear.fingerprintInfo.buyerTypeLiteral)} · ${escapeHtml(mear.fingerprintInfo.riskLabelLiteral)} (${escapeHtml(mear.fingerprintInfo.summary)})
        </div>

        <details class="carrier-details">
          <summary>Ver comparación completa de las 7 transportadoras (cotización real MCP)</summary>
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Transportadora</th>
                  <th>Flete ida real</th>
                  <th>Prob. entrega</th>
                  <th>Si devuelve (2×)</th>
                  <th>Ganancia esperada</th>
                </tr>
              </thead>
              <tbody>${carrierRows}</tbody>
            </table>
          </div>
        </details>
      </div>

      <!-- PASO 3: TU APROBACIÓN -->
      <div class="step-card">
        <div class="step-head" style="margin-bottom:4px">
          <h3 class="step-title"><span class="step-num">3</span> Tu aprobación (nada se envía solo)</h3>
          ${decision ? `<span class="badge badge-real">✓ ${escapeHtml(decision.decision)}</span>` : `<span class="badge badge-hitl">Pendiente de tu clic</span>`}
        </div>
        <div class="action-bar">
          <button class="btn-primary" id="btn-approve-predispatch" ${blocked ? "disabled" : ""}>
            ${blocked ? "Despacho bloqueado (pierde dinero)" : decision ? `✓ ${decision.decision} · Editar` : "Aprobar y enviar por WhatsApp ↗"}
          </button>
          ${blocked ? `<button class="btn-ghost danger" id="btn-stop-dispatch">Detener envío y registrar</button>` : ""}
          ${decision && decision.decision === "APROBADO" ? `<a class="btn-ghost" href="${waUrl}" target="_blank" rel="noopener noreferrer">Reabrir WhatsApp ↗</a>` : ""}
          <button class="btn-ghost" id="btn-copy-predispatch-msg">Copiar mensaje</button>
        </div>
      </div>
    </div>
  `;

  document.getElementById("btn-run-ai-audit").addEventListener("click", async () => {
    showToast(`Auditando ${order.orderId} con ${state.aiConfig.provider.toUpperCase()}...`);
    const freshAudit = await runSmartAddressAudit(order, state.aiConfig);
    state.auditCache.set(order.orderId, freshAudit);
    renderPreDispatchList();
    renderPreDispatchDetail();
    showToast(`Auditoría actualizada (${freshAudit.engine})`);
  });

  document.getElementById("btn-copy-predispatch-msg").addEventListener("click", () => {
    copyText(currentMessage, "Mensaje copiado al portapapeles");
  });

  detailEl.querySelectorAll("[data-fix]").forEach((btn) => {
    btn.addEventListener("click", () => applyFix(order, btn.dataset.fix, fixes));
  });

  const stopBtn = document.getElementById("btn-stop-dispatch");
  if (stopBtn) {
    stopBtn.addEventListener("click", () => {
      const now = new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      state.approvedDecisions.set(order.orderId, { decision: "DETENIDO", editedText: currentMessage });
      state.hitlLog.unshift({
        time: now,
        orderId: order.orderId,
        module: "1. Antes de enviar",
        aiRecommendation: "Detener envío: ganancia esperada negativa",
        decision: "DETENIDO",
        protectedCOP: Math.round(Math.abs(mear.recommended?.mear || 0))
      });
      renderAll();
      showToast(`${order.orderId}: envío detenido y registrado en el historial`);
    });
  }

  document.getElementById("btn-approve-predispatch").addEventListener("click", () => {
    if (blocked) return;
    const protectedCOP = Math.max(
      0,
      Math.round((mear.recommended?.lossIfReturned || 34000) * (audit.riskLevel === "ALTO" ? 0.5 : 0.25) + Math.max(0, mear.mearDelta))
    );
    openHitlModal({
      orderId: order.orderId,
      module: "1. Antes de enviar",
      title: `Aprobar decisión — ${order.orderId}`,
      summaryHtml: `
        <strong>Pedido:</strong> ${escapeHtml(order.orderId)} (${escapeHtml(order.city)})<br/>
        <strong>Dirección:</strong> Riesgo ${audit.riskLevel} (${audit.issues.length} alerta/s)<br/>
        <strong>Transportadora sugerida:</strong> ${escapeHtml(mear.recommended?.carrier || "Detener envío")} (ganancia esperada ${mear.recommended ? formatCOP(mear.recommended.mear) : "N/D"})<br/>
        <strong>Ahorro estimado protegido:</strong> ${formatCOP(protectedCOP)}
      `,
      aiRecommendation: mear.negativeMarginAlert
        ? "Detener envío individual (margen negativo) y ofrecer combo"
        : `Corregir dirección + asignar ${mear.recommended?.carrier || "óptima"}`,
      editableText: currentMessage,
      protectedCOP
    });
  });
}

/* ==================== 2. NOVEDADES ==================== */

function renderLossBlock(order, mear, fixes) {
  const rec = mear.recommended;
  if (!rec || !fixes) {
    return `<div class="alert-banner"><strong>Despacho bloqueado:</strong> ninguna transportadora cotizó para esta ruta.</div>`;
  }
  const price = order.retailPrice;
  const comboCard = fixes.combo
    ? `<div class="fix-card">
        <span class="eyebrow">Opción B · Vender combo</span>
        <div class="fix-title">${fixes.combo.units} unidades por ${formatCOP(fixes.combo.price)}</div>
        <div class="fix-gain ok">Ganancia esperada: +${formatCOP(fixes.combo.profit)}</div>
        <p class="muted small">El flete se reparte entre ${fixes.combo.units} productos. Supone el mismo flete; vuelve a cotizar con <code>quote_shipping</code> antes de generar guía.</p>
        <button class="btn-ghost" data-fix="combo">Aplicar combo x${fixes.combo.units}</button>
      </div>`
    : `<div class="fix-card">
        <span class="eyebrow">Opción B · Vender combo</span>
        <div class="fix-title">Hasta 6 unidades no alcanza</div>
        <p class="muted small">Con este flete y costo, un combo no deja ganancia suficiente. Usa el ajuste de precio.</p>
      </div>`;

  const undo = order.original
    ? `<button class="btn-ghost" data-fix="undo">Deshacer ajuste (volver a ${formatCOP(order.original.retailPrice)})</button>`
    : "";

  return `
    <div class="alert-banner">
      <strong>Despacho bloqueado: este pedido pierde dinero.</strong>
      Con ${escapeHtml(rec.carrier)} (la mejor opción) esperas <strong>${formatCOP(rec.mear)}</strong> por pedido: el flete de ida y de regreso se come tu margen de ${formatCOP(price - order.supplierCost)}.
      No se puede aprobar hasta que ajustes precio o combo, o detengas el envío.
    </div>
    <div class="fix-panel">
      <div class="fix-head">
        <strong>¿Cómo lo arreglamos?</strong>
        <span class="muted small">Elige una opción; la ganancia esperada se recalcula al instante.</span>
      </div>
      <div class="fix-grid">
        <div class="fix-card">
          <span class="eyebrow">Opción A · Subir el precio</span>
          <div class="fix-title">${formatCOP(fixes.suggestedPrice)} <span class="muted small">(+${Math.round(fixes.priceIncreasePct)}%)</span></div>
          <div class="fix-gain ok">Ganancia esperada: +${formatCOP(fixes.profitAtSuggested)}</div>
          <p class="muted small">Equilibrio en ${formatCOP(fixes.breakEvenPrice)}; el sugerido deja ~10% de margen. Supone que la probabilidad de entrega se mantiene.</p>
          <button class="btn-primary" data-fix="price">Aplicar precio ${formatCOP(fixes.suggestedPrice)}</button>
        </div>
        ${comboCard}
        <div class="fix-card">
          <span class="eyebrow">Opción C · Pago anticipado</span>
          <div class="fix-title">Sin contra entrega</div>
          <div class="fix-gain ${fixes.prepayProfit > 3000 ? "ok" : "warn"}">Ganancia: ${formatCOP(fixes.prepayProfit)}</div>
          <p class="muted small">Elimina el riesgo de devolución, pero con este ticket el margen queda casi en cero. Solo sirve combinado con A o B.</p>
        </div>
      </div>
      ${undo ? `<div class="action-bar">${undo}</div>` : ""}
    </div>
  `;
}

function applyFix(order, kind, fixes) {
  if (kind === "undo" && order.original) {
    order.retailPrice = order.original.retailPrice;
    order.supplierCost = order.original.supplierCost;
    order.productName = order.original.productName;
    delete order.original;
  } else if (kind === "price" && fixes?.suggestedPrice) {
    order.original ||= { retailPrice: order.retailPrice, supplierCost: order.supplierCost, productName: order.productName };
    order.retailPrice = fixes.suggestedPrice;
  } else if (kind === "combo" && fixes?.combo) {
    order.original ||= { retailPrice: order.retailPrice, supplierCost: order.supplierCost, productName: order.productName };
    order.retailPrice = fixes.combo.price;
    order.supplierCost = fixes.combo.cost;
    order.productName = `${order.original.productName} (combo x${fixes.combo.units})`;
  } else {
    return;
  }
  state.approvedDecisions.delete(order.orderId);
  renderAll();
  showToast(kind === "undo" ? "Ajuste deshecho" : "Ajuste aplicado: ganancia esperada recalculada");
}

/* ==================== 2. NOVEDADES ==================== */

function renderNovelties() {
  const grid = document.getElementById("novelties-grid");
  const ranked = rankNovelties(state.noveltyOrders);
  grid.innerHTML = "";

  for (const item of ranked) {
    const decision = state.approvedDecisions.get(item.orderId);
    const activeMini = state.noveltyTabState.get(item.orderId) || "buyer";
    const buyerText = decision?.editedText || item.buyerMessage;

    const card = document.createElement("div");
    card.className = `novelty-card ${item.hoursLeftBeforeReturn <= 6 ? "sev-high" : "sev-med"}`;
    card.innerHTML = `
      <div class="order-item-top">
        <div>
          <span class="order-city">${escapeHtml(item.city)} · ${escapeHtml(item.carrier)}</span>
          <div class="muted small">${escapeHtml(item.orderId)} · ${escapeHtml(item.buyerAlias)} · Barrio ${escapeHtml(item.neighborhood)}</div>
        </div>
        <span class="clock-pill ${item.hoursLeftBeforeReturn > 6 ? "warn" : ""}">Quedan ${item.hoursLeftBeforeReturn} h</span>
      </div>

      <div class="order-prod">
        <strong>${escapeHtml(item.productName)}</strong> · Estado: <code>${escapeHtml(item.carrierStatus)}</code>
      </div>

      <div class="muted small">
        <strong>Motivo:</strong> ${escapeHtml(item.noveltyReason)} · <strong>Doble flete en riesgo:</strong> <strong class="mono">${item.doubleFreightFormatted}</strong>
      </div>

      <div class="mini-tabs" role="tablist">
        <button class="mini-tab ${activeMini === "buyer" ? "is-active" : ""}" data-mini="buyer" data-id="${escapeHtml(item.orderId)}">
          Mensaje al comprador
        </button>
        <button class="mini-tab ${activeMini === "carrier" ? "is-active" : ""}" data-mini="carrier" data-id="${escapeHtml(item.orderId)}">
          Nota para transportadora
        </button>
      </div>

      <div class="output-box ${activeMini === "carrier" ? "mono small" : ""}">
        ${escapeHtml(activeMini === "buyer" ? buyerText : item.technicalNote)}
      </div>

      <div class="action-bar" style="margin-top:2px">
        <button class="btn-primary btn-hitl-novelty" data-id="${escapeHtml(item.orderId)}">
          ${decision ? `✓ ${decision.decision} · Editar` : "Aprobar y enviar por WhatsApp ↗"}
        </button>
        ${decision && decision.decision === "APROBADO" ? `<a class="btn-ghost" href="${buildSafeWhatsAppUrl(buyerText)}" target="_blank" rel="noopener noreferrer">Reabrir WhatsApp ↗</a>` : ""}
        <button class="btn-ghost btn-copy-note" data-id="${escapeHtml(item.orderId)}">
          ${activeMini === "buyer" ? "Copiar mensaje" : "Copiar nota"}
        </button>
      </div>
    `;
    grid.appendChild(card);
  }

  grid.querySelectorAll(".mini-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.noveltyTabState.set(btn.dataset.id, btn.dataset.mini);
      renderNovelties();
    });
  });

  grid.querySelectorAll(".btn-copy-note").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = ranked.find((x) => x.orderId === btn.dataset.id);
      if (!item) return;
      const tab = state.noveltyTabState.get(item.orderId) || "buyer";
      const prev = state.approvedDecisions.get(item.orderId);
      if (tab === "buyer") {
        copyText(prev?.editedText || item.buyerMessage, `Mensaje de ${item.orderId} copiado`);
      } else {
        copyText(item.technicalNote, `Nota técnica de ${item.orderId} copiada`);
      }
    });
  });

  grid.querySelectorAll(".btn-hitl-novelty").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = ranked.find((x) => x.orderId === btn.dataset.id);
      if (!item) return;
      const prev = state.approvedDecisions.get(item.orderId);
      openHitlModal({
        orderId: item.orderId,
        module: "2. Novedades",
        title: `Aprobar rescate — ${item.orderId}`,
        summaryHtml: `
          <strong>Pedido:</strong> ${escapeHtml(item.orderId)} · <strong>Transportadora:</strong> ${escapeHtml(item.carrier)}<br/>
          <strong>Tiempo límite:</strong> Quedan ${item.hoursLeftBeforeReturn} h antes de devolución<br/>
          <strong>Flete doble protegido:</strong> ${item.doubleFreightFormatted}
        `,
        aiRecommendation: `Rescate prioritario (${item.hoursLeftBeforeReturn} h) — Mensaje + nota técnica`,
        editableText: prev?.editedText || item.buyerMessage,
        protectedCOP: Math.round(item.doubleFreightAtRisk)
      });
    });
  });
}

/* ==================== 3. IMPACTO 35% ==================== */

const SLIDER_GROUPS = [
  {
    title: "Tu operación",
    items: [
      { key: "N", label: "Pedidos COD al mes", hint: "Base N", min: 50, max: 1000, step: 50, fmt: (v) => `${v}` },
      { key: "TE0", label: "Entregas actuales sin ayuda", hint: "Tasa de partida TE₀", min: 0.5, max: 0.85, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: "avgOneWayFreight", label: "Costo promedio de 1 flete", hint: "Cotización real quote_shipping", min: 14000, max: 25000, step: 500, fmt: (v) => formatCOP(v) }
    ]
  },
  {
    title: "Prevención antes de enviar",
    items: [
      { key: "pDir", label: "Pedidos con dirección incompleta", hint: "Variable p_dir", min: 0.05, max: 0.30, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: "fDir", label: "Cuántos de esos se devuelven", hint: "Variable f_dir", min: 0.2, max: 0.8, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: "cDir", label: "Compradores que completan el dato", hint: "Variable c_dir", min: 0.3, max: 0.85, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: "deltaRouterPp", label: "Mejora por mejor transportadora", hint: "Mejor transportadora (Δp_router)", min: 0.0, max: 0.05, step: 0.005, fmt: (v) => `+${(v * 100).toFixed(1)} pp` }
    ]
  },
  {
    title: "Rescate de novedades",
    items: [
      { key: "pNov", label: "Pedidos que entran en novedad", hint: "Variable p_nov", min: 0.05, max: 0.30, step: 0.01, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: "r0", label: "Rescate actual (sin sistema)", hint: "Línea base r₀", min: 0.1, max: 0.5, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` },
      { key: "r1", label: "Rescate con Shield COD", hint: "Con reloj + doble salida r₁", min: 0.35, max: 0.8, step: 0.05, fmt: (v) => `${Math.round(v * 100)}%` }
    ]
  }
];

function renderImpactSliders() {
  const wrap = document.getElementById("impact-sliders");
  wrap.innerHTML = "";

  for (const group of SLIDER_GROUPS) {
    const box = document.createElement("div");
    box.className = "slider-group";
    box.innerHTML = `<h3>${group.title}</h3>`;

    for (const def of group.items) {
      const val = state.impactParams[def.key];
      const item = document.createElement("div");
      item.className = "slider-item";
      item.innerHTML = `
        <div class="slider-top">
          <span>${def.label}</span>
          <strong class="mono" id="val-${def.key}">${def.fmt(val)}</strong>
        </div>
        <input type="range" id="rng-${def.key}" min="${def.min}" max="${def.max}" step="${def.step}" value="${val}" />
        <span class="slider-hint">${def.hint}</span>
      `;
      const input = item.querySelector("input");
      input.addEventListener("input", () => {
        state.impactParams[def.key] = Number(input.value);
        document.getElementById(`val-${def.key}`).textContent = def.fmt(state.impactParams[def.key]);
        renderImpactResults();
        renderKpis();
      });
      box.appendChild(item);
    }
    wrap.appendChild(box);
  }

  document.getElementById("btn-reset-impact").onclick = () => {
    state.impactParams = { ...DEFAULT_IMPACT_PARAMS };
    renderImpactSliders();
    renderImpactResults();
    renderKpis();
    showToast("Valores base restaurados");
  };
}

function renderImpactResults() {
  const r = calculateImpact(state.impactParams);
  const el = document.getElementById("impact-results-panel");
  el.innerHTML = `
    <div class="panel-head" style="margin-bottom:14px">
      <div>
        <span class="eyebrow">Hoy vs. con Shield COD · estimación con supuestos explícitos</span>
        <h2>Más pedidos entregados cada mes</h2>
      </div>
      <span class="badge badge-real">+${r.gainPp} pp (+${r.relativeLiftPct}% entregas)</span>
    </div>

    <div class="impact-hero">
      <div>
        <div class="muted small" style="margin:0">De cada ${r.params.N} pedidos contra entrega:</div>
        <div class="impact-big mono">De ${r.baseDelivered} a ${r.expectedDeliveredRounded} entregadas</div>
        <div class="muted small">Pedidos que no se entregan: de <strong class="mono">${r.baseReturns}</strong> a <strong class="mono">${r.expectedReturns}</strong> (<strong class="mono" style="color:var(--ok-text)">-${Math.round(r.returnsReductionPct)}% devoluciones</strong>)</div>
        <div class="muted small">Ahorro secundario estimado en doble flete evitado: <strong class="mono" style="color:var(--brand-text)">${formatCOP(r.estimatedFreightSavedCOP)} / mes</strong></div>
      </div>
      <div>
        <div class="bar-row">
          <div class="bar-label"><span>Hoy (partida)</span><strong class="mono">${r.baseDelivered} (${r.baseRatePct}%)</strong></div>
          <div class="bar-track"><div class="bar-fill base" style="width:${Math.min(100, r.baseRatePct)}%"></div></div>
        </div>
        <div class="bar-row">
          <div class="bar-label"><span>Con Shield COD</span><strong class="mono">${r.expectedDelivered} (${r.expectedRatePct}%)</strong></div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, r.expectedRatePct)}%"></div></div>
        </div>
      </div>
    </div>

    <div class="pillars-grid">
      <div class="pillar-card">
        <span class="eyebrow">Pilar 1 · Direcciones</span>
        <div class="pillar-val mono">+${r.deltaPrevention} entregas</div>
        <div class="muted small">Corregidas antes de despachar (<code>N×p_dir×f_dir×c_dir</code>)</div>
      </div>
      <div class="pillar-card">
        <span class="eyebrow">Pilar 2 · Novedades</span>
        <div class="pillar-val mono">+${r.deltaRescue} entregas</div>
        <div class="muted small">Rescatadas antes de retorno (<code>N×p_nov×(r₁−r₀)</code>)</div>
      </div>
      <div class="pillar-card">
        <span class="eyebrow">Pilar 3 · Transportadora</span>
        <div class="pillar-val mono">+${r.deltaRouter} entregas</div>
        <div class="muted small">Mejor ruta con <code>quote_shipping</code> (<code>N×Δp_router</code>)</div>
      </div>
    </div>

    <p class="muted small">${r.overlapDisclaimer}</p>
  `;
}

/* ==================== 4. HISTORIAL HITL ==================== */

function renderAuditLog() {
  const tbody = document.getElementById("audit-tbody");
  if (!state.hitlLog.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="muted" style="text-align:center;padding:28px">
          Todavía no has aprobado ningún pedido. Ve a <strong>1. Antes de enviar</strong> o <strong>2. Novedades</strong> y haz clic en <strong>Aprobar</strong> para ver el registro aquí.
        </td>
      </tr>
    `;
    return;
  }
  tbody.innerHTML = state.hitlLog
    .map(
      (entry) => `
      <tr>
        <td class="mono small">${escapeHtml(entry.time)}</td>
        <td class="mono"><strong>${escapeHtml(entry.orderId)}</strong></td>
        <td class="small">${escapeHtml(entry.module)}</td>
        <td class="small">${escapeHtml(entry.aiRecommendation)}</td>
        <td><span class="badge ${entry.decision === "APROBADO" ? "badge-real" : entry.decision === "DETENIDO" ? "badge-warn" : "badge-high"}">${escapeHtml(entry.decision)}</span></td>
        <td class="mono">${entry.decision === "APROBADO" || entry.decision === "DETENIDO" ? formatCOP(entry.protectedCOP) : "$0"}</td>
      </tr>
    `
    )
    .join("");
}

function bindAuditExport() {
  document.getElementById("btn-export-json").addEventListener("click", () => {
    downloadFile(
      "shield_cod_historial_hitl.json",
      JSON.stringify({ exportedAt: new Date().toISOString(), piiStored: false, entries: state.hitlLog }, null, 2),
      "application/json"
    );
  });

  document.getElementById("btn-export-csv").addEventListener("click", () => {
    const header = "hora,orderId,etapa,recomendacion_ia,decision_humana,valor_protegido_cop\n";
    const rows = state.hitlLog
      .map((e) =>
        [e.time, e.orderId, e.module, e.aiRecommendation, e.decision, e.decision === "APROBADO" || e.decision === "DETENIDO" ? e.protectedCOP : 0]
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(",")
      )
      .join("\n");
    downloadFile("shield_cod_historial_hitl.csv", header + rows, "text/csv;charset=utf-8;");
  });

  document.getElementById("btn-clear-audit").addEventListener("click", () => {
    state.hitlLog = [];
    state.approvedDecisions.clear();
    renderAll();
    showToast("Historial de sesión limpiado");
  });
}

/* ==================== MODALS & IMPORTER ==================== */

function openHitlModal(payload) {
  state.pendingHitl = payload;
  document.getElementById("hitl-title").textContent = payload.title;
  document.getElementById("hitl-summary").innerHTML = payload.summaryHtml;
  document.getElementById("hitl-editable-text").value = payload.editableText;
  document.getElementById("hitl-modal").hidden = false;
}

function bindHitlModal() {
  const modal = document.getElementById("hitl-modal");
  const close = () => {
    modal.hidden = true;
    state.pendingHitl = null;
  };
  document.getElementById("btn-close-hitl").addEventListener("click", close);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) close();
  });

  const commit = (decision, openWhatsApp = false) => {
    if (!state.pendingHitl) return;
    const edited = sanitizeTextNoPII(document.getElementById("hitl-editable-text").value.trim());
    const now = new Date().toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

    state.approvedDecisions.set(state.pendingHitl.orderId, { decision, editedText: edited });
    state.hitlLog.unshift({
      time: now,
      orderId: state.pendingHitl.orderId,
      module: state.pendingHitl.module,
      aiRecommendation: state.pendingHitl.aiRecommendation,
      decision,
      protectedCOP: state.pendingHitl.protectedCOP
    });

    const id = state.pendingHitl.orderId;
    close();
    renderAll();

    if (openWhatsApp && decision === "APROBADO") {
      const waUrl = buildSafeWhatsAppUrl(edited);
      window.open(waUrl, "_blank", "noopener,noreferrer");
      showToast(`${id}: aprobado, guardado y redirigiendo a WhatsApp`);
    } else {
      showToast(`${id}: decisión '${decision}' guardada en Historial HITL`);
    }
  };

  document.getElementById("btn-hitl-confirm").addEventListener("click", () => commit("APROBADO", true));
  document.getElementById("btn-hitl-save-only").addEventListener("click", () => commit("APROBADO", false));
  document.getElementById("btn-hitl-reject").addEventListener("click", () => commit("RECHAZADO", false));
}

function bindAiModal() {
  const modal = document.getElementById("ai-modal");
  const sel = document.getElementById("ai-provider-select");
  const fGem = document.getElementById("field-gemini-model");
  const fCla = document.getElementById("field-claude-model");
  const fKey = document.getElementById("field-api-key");

  const syncFields = () => {
    const p = sel.value;
    fGem.hidden = p !== "gemini";
    fCla.hidden = p !== "claude";
    fKey.hidden = p === "local";
  };

  document.getElementById("btn-open-ai").addEventListener("click", () => {
    sel.value = state.aiConfig.provider || "local";
    document.getElementById("ai-gemini-model").value = state.aiConfig.geminiModel || "gemini-2.5-flash";
    document.getElementById("ai-claude-model").value = state.aiConfig.claudeModel || "claude-3-5-haiku-latest";
    document.getElementById("ai-api-key").value = state.aiConfig.apiKey || "";
    syncFields();
    modal.hidden = false;
  });

  sel.addEventListener("change", syncFields);
  document.getElementById("btn-close-ai").addEventListener("click", () => (modal.hidden = true));
  modal.addEventListener("click", (e) => {
    if (e.target === modal) modal.hidden = true;
  });

  document.getElementById("btn-clear-key").addEventListener("click", () => {
    document.getElementById("ai-api-key").value = "";
    state.aiConfig.apiKey = "";
    saveAiConfig(state.aiConfig);
    updateEngineBadge();
    showToast("API key borrada de la sesión");
  });

  document.getElementById("btn-save-ai").addEventListener("click", () => {
    state.aiConfig = {
      provider: sel.value,
      geminiModel: document.getElementById("ai-gemini-model").value,
      claudeModel: document.getElementById("ai-claude-model").value,
      apiKey: document.getElementById("ai-api-key").value.trim()
    };
    saveAiConfig(state.aiConfig);
    updateEngineBadge();
    modal.hidden = true;
    showToast(`Motor de IA activo: ${state.aiConfig.provider.toUpperCase()}`);
  });
}

function updateEngineBadge() {
  const lbl = document.getElementById("active-engine-label");
  if (state.aiConfig.provider === "gemini") {
    lbl.textContent = state.aiConfig.apiKey ? "Gemini Free · Activo" : "Gemini (sin key → Local)";
  } else if (state.aiConfig.provider === "claude") {
    lbl.textContent = state.aiConfig.apiKey ? "Claude API · Activo" : "Claude (sin key → Local)";
  } else {
    lbl.textContent = "IA Local · $0";
  }
}

function bindMcpImporter() {
  const area = document.getElementById("mcp-json-input");
  const status = document.getElementById("mcp-import-status");

  document.getElementById("btn-load-sample-mcp").addEventListener("click", () => {
    const sample = {
      source: "dropi-mcp v0.1.0 (salida enmascarada)",
      preDispatchOrders: [
        {
          orderId: "ORD-MCP-9001",
          buyerAlias: "Comprador #Z09",
          maskedPhone: "+57 3•• ••• ••77",
          city: "BOGOTA",
          department: "Cundinamarca",
          neighborhood: "Usaquén",
          addressMasked: "Carrera 7 # 116-50, Edificio Norte",
          addressValidation: "Failed validation",
          productId: 185920,
          productName: "Secador 5 en 1 Ergonómico",
          supplierCost: 55000,
          retailPrice: 119900,
          quoteKey: "BOGOTA_185920_119900",
          defaultCarrier: "INTERRAPIDISIMO"
        }
      ]
    };
    area.value = JSON.stringify(sample, null, 2);
  });

  document.getElementById("btn-import-mcp-json").addEventListener("click", () => {
    try {
      const parsed = JSON.parse(area.value);
      let added = 0;
      if (Array.isArray(parsed.preDispatchOrders)) {
        for (const raw of parsed.preDispatchOrders) {
          const clean = {
            ...raw,
            orderId: sanitizeTextNoPII(raw.orderId || `ORD-MCP-${Date.now()}`),
            buyerAlias: maskBuyerName(raw.buyerAlias, added + 1),
            maskedPhone: maskPhone(raw.maskedPhone || raw.phone),
            addressMasked: sanitizeTextNoPII(raw.addressMasked || raw.direction || ""),
            quoteKey: raw.quoteKey && state.quotes.real_quotes[raw.quoteKey] ? raw.quoteKey : "BOGOTA_185920_119900"
          };
          delete clean.phone;
          delete clean.name;
          delete clean.surname;
          state.preDispatchOrders.unshift(clean);
          state.auditCache.set(clean.orderId, auditColombianAddress(clean));
          state.selectedOrderId = clean.orderId;
          added++;
        }
      }
      if (added === 0) {
        status.textContent = "El JSON no contenía 'preDispatchOrders' válidas.";
        return;
      }
      renderAll();
      status.textContent = `✓ ${added} pedido(s) cargado(s) en 1. Antes de enviar.`;
      showToast(`${added} pedido(s) enmascarados cargados`);
    } catch (e) {
      status.textContent = `Error JSON: ${e.message}`;
    }
  });
}

function bindNavigation() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => {
        b.classList.remove("is-active");
        b.setAttribute("aria-selected", "false");
      });
      document.querySelectorAll(".view-section").forEach((v) => v.classList.remove("is-active"));
      btn.classList.add("is-active");
      btn.setAttribute("aria-selected", "true");
      document.getElementById(`view-${btn.dataset.tab}`).classList.add("is-active");
    });
  });
}

function copyText(text, msg) {
  navigator.clipboard?.writeText(text).then(
    () => showToast(msg),
    () => showToast("Copia manual disponible en pantalla")
  );
}

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

let toastTimer;
function showToast(message) {
  const el = document.getElementById("toast");
  el.textContent = message;
  el.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-visible"), 3000);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

init().catch((err) => {
  console.error("Error inicializando Shield COD:", err);
  showToast("Error cargando datos locales");
});



