# Shield COD — IA+MCP que previene devoluciones y rescata novedades a tiempo

Aplicación web estática + instrucciones de agente para el **MCP oficial de Dropi**. Ayuda a un dropshipper colombiano a **entregar más pedidos contra entrega (COD)**: decide qué vender y a dónde **antes de pautar**, bloquea pedidos que pierden dinero **antes de despachar** y prioriza el rescate de novedades **antes de que se devuelvan**. Toda acción pasa por aprobación humana (HITL).

## Qué hace (6 pestañas)

1. **Mapa COD (antes de vender):** cruza producto × ciudad con tarifas reales de `quote_shipping(cash_on_delivery=true)`. Clasifica cada ruta en *Rentable*, *Margen bajo*, *Pierde dinero*, *Sin COD* o *Sin cotizar*, muestra los rechazos literales de cada transportadora y propone punto de equilibrio, precio sugerido o combo.
2. **Antes de enviar:** audita la dirección (Claude, o reglas colombianas sin IA si no hay key), calcula la ganancia esperada (MEAR) por transportadora y bloquea pedidos con margen negativo hasta que el humano corrija precio, combo o detenga el envío.
3. **Novedades:** ordena los pedidos en novedad por horas restantes y genera mensaje al comprador (`https://wa.me/?text=...`, sin teléfono en la URL) + nota técnica para la transportadora.
4. **Resultados:** modelo de impacto con fórmula y supuestos editables; escenarios **pesimista 73 / base 79 / optimista 86** entregas por cada 100 pedidos (partida 70).
5. **Historial HITL:** recomendación vs. decisión humana, solo en memoria de sesión, exportable a CSV/JSON.
6. **Conexión MCP:** importador de JSON enmascarado (`real_quotes` y/o `preDispatchOrders`) y matriz Real vs. Supuesto vs. Simulado.

### Fórmula de ganancia esperada (MEAR)
```
MEAR = P_e × (Precio − Costo − Flete_ida − Comisiones) − (1 − P_e) × (Flete_ida + Flete_retorno)
```
Fletes: reales (`quote_shipping`). Comisión: 3 %. Flete de retorno = flete de ida (supuesto). P_e: **supuesto** por ciudad/transportadora mientras la cuenta no tenga historial; se reemplaza con `analyze_sales`.

## Qué es real y qué no

| Real (MCP) | Supuesto | Simulado |
|---|---|---|
| Catálogo, 7 transportadoras, 5 ciudades DANE, estados, 58 tarifas COD y 26 rechazos en 12 rutas, `list_orders` (0 órdenes) | P_e por ciudad/transportadora, tasa de partida 70 %, parámetros del modelo de impacto | 6 pedidos pre-despacho, 4 novedades, huella del comprador en la demo, reloj de horas |

Detalle completo en [`docs/matriz_real_vs_simulado.md`](./docs/matriz_real_vs_simulado.md). El Mapa nunca inventa tarifas: las rutas no cotizadas se muestran como "Sin cotizar".

## Cómo usarlo con tu propia cuenta

1. Conecta el MCP `https://mcp.dropi.co/mcp` en Claude (ver [`mcp.example.json`](./mcp.example.json)) e inicia sesión OAuth.
2. Carga [`prompts/shield_cod_mcp_system_prompt.md`](./prompts/shield_cod_mcp_system_prompt.md) como instrucciones del proyecto.
3. Completa el Mapa: en la pestaña **1. Mapa COD** pulsa **Copiar prompt para cotizar lo pendiente** (o usa [`prompts/prompt_cotizar_mapa.md`](./prompts/prompt_cotizar_mapa.md)), pégalo en Claude y pega el JSON resultante en **6. Conexión MCP → Importar**.
4. Para pedidos reales: pide a Claude *"Ejecuta Shield COD sobre mis pedidos pendientes en JSON enmascarado"* e impórtalos igual. Un pedido solo se carga si su ruta tiene cotización real.
5. *(Opcional)* Botón de motor arriba a la derecha: pega tu API key de Claude (se guarda solo en `sessionStorage`). Sin key, la auditoría usa **Reglas CO (sin IA)** y así se rotula.

## Ejecutar

```bash
python -m http.server 8080   # o: npx serve .
```
Abre `http://localhost:8080`. Funciona sin backend ni API keys.

**GitHub Pages:** sube `shield-cod/` a un repositorio público → *Settings → Pages → Deploy from a branch (main, /root)*.

## Estructura

```text
shield-cod/
├── index.html                  # App (6 pestañas)
├── assets/styles.css
├── src/
│   ├── app.js                  # Interfaz, HITL, importador
│   ├── ai/providerAdapter.js   # Claude (principal) | Reglas CO sin IA | Gemini opcional
│   ├── engine/
│   │   ├── profitMap.js        # Mapa de Rentabilidad COD
│   │   ├── mearRouter.js       # Ganancia esperada + precio/combo
│   │   ├── addressAuditor.js   # Reglas de direcciones colombianas
│   │   ├── noveltyRadar.js     # Prioridad por reloj + doble salida
│   │   ├── impactModel.js      # Modelo de impacto y escenarios
│   │   └── maskPrivacy.js      # Enmascarado de datos personales
│   └── data/
│       ├── realQuotesSnapshot.json   # REAL (MCP, solo lectura)
│       └── anchoredOrdersDemo.json   # SIMULADO (enmascarado)
├── prompts/
│   ├── shield_cod_mcp_system_prompt.md
│   ├── prompt_cotizar_mapa.md
│   ├── sesion_verificacion_mcp.md
│   ├── schema_json_salida.json
│   └── ejemplo_solicitud_resultado.md
└── docs/
    ├── matriz_real_vs_simulado.md
    └── modelo_impacto_35.csv
```

## Privacidad y cumplimiento

- Sin marca de terceros en nombre, logo o interfaz.
- Sin base de datos de compradores: datos enmascarados; historial solo en memoria de sesión.
- `create_order` bloqueado: requiere confirmación humana expresa por operación y la demo nunca lo ejecuta.
- API keys solo en `sessionStorage`; nunca en el código ni en el repositorio.
