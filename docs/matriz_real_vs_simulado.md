# Matriz Oficial: Real hoy vs. Simulado + Inventario MCP (`dropi-mcp` v0.1.0)

> Transparencia total exigida por T&C 8.3(g) y 15(c). Toda capacidad marcada como **REAL** fue probada en vivo sobre la cuenta Colombia conectada a `https://mcp.dropi.co/mcp` vía OAuth 2.1 (`mcp-remote`), generando evidencia directa en los registros del MCP.

## 1. Matriz Real vs. Simulado

| Componente | Real hoy | Simulado | Evidencia / Justificación |
|---|---|---|---|
| Catálogo, stock y precios de proveedor | ✅ **Real** | — | `list_products`, `list_categories` ejecutados sobre cuenta real |
| 7 transportadoras habilitadas en Colombia | ✅ **Real** | — | `list_carriers` / `dropi://logistic/carriers` (`VELOCES`, `ENVIA`, `INTERRAPIDISIMO`, `DOMINA`, `COORDINADORA`, `99MINUTOS`, `TCC`) |
| Departamentos y ciudades con código DANE | ✅ **Real** | — | `list_departments`, `search_cities` (Bogotá `11001000`, Medellín `05001000`, Cali `76001000`, Barranquilla `08001000`, Bucaramanga `68001000`) |
| Cotización COD multi-transportadora | ✅ **Real** | — | `quote_shipping(cash_on_delivery=true)` con tarifas reales y reglas reales (ej. rechazo Interrapidísimo COD <\$45.000 y cobertura 99Minutos) |
| 207 estados de orden y filtro de validación de dirección | ✅ **Real** | — | `list_statuses`, `list_orders(address_validation=...)`, `get_order` |
| Huella digital oficial de entrega/devolución | ✅ **Real** | — | `get_customer_fingerprint_profile` (integrado en prompt y motor MEAR cumpliendo sus 5 reglas oficiales) |
| Auditoría semántica de direcciones y redacción | ✅ **Real** | — | Ejecutable en Torre de Control con **Modo Local ($0)**, **Gemini Free API** o **Claude API** |
| Envío asistido por WhatsApp + nota técnica | ✅ **Real** | — | Enlace `https://wa.me/?text=...` (sin teléfono en URL) + botón copiar nota; clic humano obligatorio |
| Lote de órdenes pendientes y en novedad | — | 🟡 **Simulado** | Cuenta nueva (`list_orders` devolvió `count: 0`); lote 100 % enmascarado **anclado en productos reales, ciudades DANE reales, estados reales y cotizaciones reales de `quote_shipping`** |
| Reloj de horas límite antes de devolución | — | 🟡 **Simulado** | Parámetro operativo configurable (el MCP no expone temporizador de bodega por transportadora) |
| Creación de órdenes reales (`create_order`) | ❌ **Bloqueado en demo** | — | Regla HITL obligatoria (T&C 14(f)): el flujo se detiene en la pantalla de confirmación humana |

## 2. Inventario completo de los 11 Tools del MCP (`dropi-mcp` v0.1.0)

1. `list_products` (lectura) — catálogo, stock, variaciones y precios.
2. `list_categories` (lectura / `dropi://products/categories`) — categorías exactas.
3. `list_carriers` (lectura / `dropi://logistic/carriers`) — transportadoras habilitadas.
4. `list_departments` (lectura / `dropi://logistic/departments`) — departamentos.
5. `search_cities` (lectura) — `id`, `department_id` y `cod_dane`.
6. `quote_shipping` (lectura) — cotización COD real de todas las transportadoras habilitadas.
7. `list_statuses` (lectura / `dropi://orders/statuses`) — 207 estados genéricos y por transportadora.
8. `list_orders` (lectura) — listado filtrado por estado, fechas, ciudad, transportadora y `address_validation`.
9. `get_order` (lectura) — detalle completo y `tracking_code` de una orden.
10. `get_customer_fingerprint_profile` (lectura) — `buyer_type`, `risk_label`, `delivery_probability` y `return_probability` sin PII.
11. `create_order` (escritura — bloqueado sin HITL) — su schema confirma que hoy no existe endpoint de actualización de órdenes.

**Prompt oficial incluido en el servidor MCP:** `analyze_sales` (efectividad real `ENTREGADO` vs `DEVOLUCION EXITOSA`).
