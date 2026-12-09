import { auditColombianAddress } from "../engine/addressAuditor.js";
import { sanitizeTextNoPII } from "../engine/maskPrivacy.js";

/**
 * Adaptador Multi-Modelo Agnóstico (Plan v3):
 *  1) 'local'  -> Costo $0, instantáneo, funciona offline y en ventana de incógnito.
 *  2) 'gemini' -> Gemini Free API (gemini-2.5-flash) con API key opcional SOLO en sessionStorage.
 *  3) 'claude' -> Claude API (opcional BYOK en sessionStorage; si CORS o falta key, cae seguro a 'local').
 *
 * Seguridad: NUNCA se guarda ninguna API key en el repositorio ni en localStorage persistente.
 */

const STORAGE_KEY = "shield_cod_ai_session_cfg";

export function loadAiConfig() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        provider: "local",
        geminiModel: "gemini-2.5-flash",
        claudeModel: "claude-3-5-haiku-latest",
        apiKey: ""
      };
    }
    return JSON.parse(raw);
  } catch {
    return { provider: "local", geminiModel: "gemini-2.5-flash", claudeModel: "claude-3-5-haiku-latest", apiKey: "" };
  }
}

export function saveAiConfig(cfg) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Modo incógnito ultra restrictivo: mantener solo en memoria
  }
}

export async function runSmartAddressAudit(order, cfg) {
  const localAudit = auditColombianAddress(order);
  const provider = cfg?.provider || "local";
  const apiKey = (cfg?.apiKey || "").trim();

  if (provider === "local" || !apiKey) {
    return {
      ...localAudit,
      engine: provider === "local"
        ? "Modo Local (Heurística CO · $0)"
        : `${provider.toUpperCase()} sin key → Fallback Local ($0)`
    };
  }

  const prompt = [
    "Eres Shield COD, auditor experto en direcciones logísticas de Colombia para entregas contra entrega.",
    "NO inventes datos personales ni devuelvas teléfonos reales. Responde SOLO en JSON válido con las claves:",
    '{"riskLevel":"ALTO|MEDIO|BAJO","issues":["..."],"suggestedQuestion":"..."}',
    `Ciudad: ${order.city}`,
    `Barrio: ${order.neighborhood || "(vacío)"}`,
    `Dirección enmascarada: ${sanitizeTextNoPII(order.addressMasked)}`,
    `Estado address_validation MCP: ${order.addressValidation}`,
    `Producto: ${order.productName}`,
    "Redacta 'suggestedQuestion' en español de Colombia, tono amable, máximo 220 caracteres, sin inventar nombres."
  ].join("\n");

  try {
    let rawText = "";
    if (provider === "gemini") {
      const model = cfg.geminiModel || "gemini-2.5-flash";
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.2, responseMimeType: "application/json" }
        })
      });
      if (!resp.ok) throw new Error(`Gemini HTTP ${resp.status}`);
      const data = await resp.json();
      rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    } else if (provider === "claude") {
      const model = cfg.claudeModel || "claude-3-5-haiku-latest";
      const resp = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "anthropic-dangerous-direct-browser-access": "true"
        },
        body: JSON.stringify({
          model,
          max_tokens: 350,
          temperature: 0.2,
          messages: [{ role: "user", content: prompt }]
        })
      });
      if (!resp.ok) throw new Error(`Claude HTTP ${resp.status}`);
      const data = await resp.json();
      rawText = data?.content?.[0]?.text || "";
    }

    const parsed = extractJsonObject(rawText);
    if (parsed && parsed.suggestedQuestion) {
      return {
        ...localAudit,
        riskLevel: ["ALTO", "MEDIO", "BAJO"].includes(parsed.riskLevel) ? parsed.riskLevel : localAudit.riskLevel,
        issues: Array.isArray(parsed.issues) && parsed.issues.length ? parsed.issues.map(sanitizeTextNoPII) : localAudit.issues,
        suggestedQuestion: sanitizeTextNoPII(parsed.suggestedQuestion),
        engine: provider === "gemini" ? `Gemini Free (${cfg.geminiModel || "gemini-2.5-flash"})` : `Claude API (${cfg.claudeModel || "claude-3-5-haiku"})`
      };
    }
    throw new Error("Respuesta JSON incompleta");
  } catch (err) {
    return {
      ...localAudit,
      engine: `Fallback Local (${provider} no disponible: ${err.message})`
    };
  }
}

function extractJsonObject(text) {
  if (!text) return null;
  const trimmed = text.trim().replace(/^```json\s*/i, "").replace(/```$/i, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      return JSON.parse(match[0]);
    } catch {
      return null;
    }
  }
}
