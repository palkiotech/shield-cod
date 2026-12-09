# Matriz Real vs. Supuesto vs. Simulado — Shield COD

> Transparencia exigida por T&C 8.3(g) y 15(c). **REAL** = dato devuelto por el MCP oficial (`https://mcp.dropi.co/mcp`, `dropi-mcp` v0.1.0) en modo solo lectura sobre una cuenta Colombia. **SUPUESTO** = parámetro declarado que la cuenta aún no permite medir. **SIMULADO** = dato de demostración, marcado como tal en la app.

## 1. Matriz

| Componente | Estado | Evidencia / justificación |
|---|---|---|
| Catálogo: 4 productos con costo proveedor, precio sugerido y stock | ✅ **Real** | `list_products` (Secador 5 en 1, Tensiómetro digital, Fenogreco x100, Gorra infantil) |
| 7 transportadoras habilitadas | ✅ **Real** | `list_carriers`: VELOCES, ENVIA, INTERRAPIDISIMO, DOMINA, COORDINADORA, 99MINUTOS, TCC |
| 5 ciudades con `id` y código DANE | ✅ **Real** | `search_cities`: Bogotá 11001000, Medellín 05001000, Cali 76001000, Barranquilla 08001000, Bucaramanga 68001000 |
| Tarifas COD y rechazos por transportadora | ✅ **Real** | `quote_shipping(cash_on_delivery=true)`: 12 rutas (2 sesiones de solo lectura), 58 tarifas ($12.848 a $24.264; promedio $18.971) y 26 rechazos con su motivo literal |
| Estados de orden | ✅ **Real** | `list_statuses` |
| Pedidos de la cuenta | ✅ **Real · 0 órdenes** | `list_orders` devolvió `count: 0` (cuenta nueva). Por eso los pedidos de la demo son simulados |
| Mapa de Rentabilidad COD (producto × ciudad) | ✅ **Real** en tarifas · 🟠 **Supuesto** en P_e | 12 de 20 rutas con cotización real; las 8 restantes se muestran como **"Sin cotizar"** (nunca se inventan) |
| Probabilidad de entrega (P_e) por ciudad/transportadora | 🟠 **Supuesto** | Cuenta sin historial. Se reemplaza por la efectividad real (`analyze_sales`) cuando haya pedidos |
| Huella del comprador | 🔵 **Integrada · demo simulada** | `get_customer_fingerprint_profile` está integrado respetando sus reglas oficiales; en la demo los valores son simulados (sin pedidos reales no hay teléfonos que consultar) |
| Detalle de orden | 🔵 **Integrado sin datos** | `get_order` (sin órdenes en la cuenta) |
| Auditoría de direcciones | ✅ **Claude (IA)** · alternativa **Reglas CO (sin IA)** | Con API key de Claude en memoria de sesión la auditoría la hace Claude; sin key se usan reglas deterministas de direcciones colombianas (no es IA y así se rotula) |
| Mensaje WhatsApp + nota técnica | ✅ **Real** | `https://wa.me/?text=...` sin teléfono en la URL; clic humano obligatorio |
| 6 pedidos pre-despacho y 4 novedades | 🟡 **Simulado** | Enmascarados y anclados en productos, ciudades y tarifas reales |
| Reloj de horas antes de devolución | 🟡 **Simulado** | El MCP no expone temporizador de bodega por transportadora |
| Cifra de impacto 70 → 79 | 🟠 **Supuesto** | Modelo con fórmula y supuestos editables; escenarios 73 / 79 / 86 (ver `modelo_impacto_35.csv`) |
| `create_order` | ❌ **Bloqueado** | HITL obligatorio (T&C 14(f)); la demo nunca lo ejecuta |

## 2. Tools del MCP

**Usados con datos reales (6):** `list_products`, `list_carriers`, `list_statuses`, `search_cities`, `quote_shipping`, `list_orders` (0 órdenes).

**Integrados, sin datos todavía (2):** `get_order`, `get_customer_fingerprint_profile`.

**Previsto (prompt del servidor):** `analyze_sales` (efectividad `ENTREGADO` vs `DEVOLUCION EXITOSA`) para reemplazar el supuesto de P_e.

**Bloqueado:** `create_order` (solo con confirmación humana expresa por operación; no se usa en la demo).

## 3. Hallazgos reales del catálogo (sin supuestos)

"Si se entrega" = precio − costo − tarifa COD más barata, antes de comisión.

- **Gorra $26.000** pierde aunque se entregue: **−$1.848** en Bogotá (ENVIA $12.848) y **−$5.450** en Medellín y Cali (VELOCES $16.450).
- **Fenogreco $29.000**: **−$2.244** en Bogotá (ENVIA $16.744) y **$154** en Medellín y Cali (ENVIA $14.346).
- **Interrapidísimo** rechaza las 6 rutas de esos dos productos: solo acepta contra entrega desde $45.000.
- **99MINUTOS** no aceptó ninguna de las 12 rutas (en 8 responde que no ofrece contra entrega en la ciudad).
- **VELOCES** no está disponible para el fenogreco ni hacia Barranquilla/Bucaramanga; **DOMINA** no está disponible para el fenogreco.
- **26 rechazos** en 12 rutas: elegir "la de siempre" puede fallar antes de despachar.
- Productos de ticket alto (Secador, Tensiómetro): rentables en las 6 rutas cotizadas ($33.795 a $49.454 si se entregan).

## 4. Estimaciones del Mapa (usan el supuesto de P_e)

| Ruta | Ganancia esperada | Equilibrio | Precio sugerido | Combo |
|---|---|---|---|---|
| Fenogreco → Medellín | −$6.031 | $36.700 | $43.000 (+$4.968) | ×2 a $58.000 (+$5.009) |
| Fenogreco → Cali | −$6.591 | $37.700 | $44.000 (+$4.904) | ×2 a $58.000 (+$4.177) |
| Fenogreco → Bogotá | −$8.885 | $40.400 | $47.000 (+$5.258) | ×3 a $87.000 (+$13.196) |
| Gorra → Bogotá | −$6.785 | $34.400 | $40.000 (+$4.622) | ×3 a $78.000 (+$10.384) |
| Gorra → Medellín | −$11.031 | $39.900 | $46.000 (+$4.877) | ×3 a $78.000 (+$5.730) |
| Gorra → Cali | −$11.564 | $41.000 | $47.000 (+$4.732) | ×3 a $78.000 (+$4.788) |

El combo supone el mismo flete por envío: se vuelve a cotizar antes de pautar.
