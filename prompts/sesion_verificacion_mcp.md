# Sesión de verificación MCP (solo lectura) — antes de enviar la postulación

> Objetivo: que los registros del MCP muestren el uso de cada tool que se declara en los textos de la postulación (T&C 8.3(g)). Ejecútala en Claude con el conector MCP autenticado en **tu propia cuenta**. Dura unos 5 minutos.

---

Trabaja en **modo solo lectura**. Prohibido: `create_order` o cualquier escritura; consultar teléfonos de terceros; mostrar datos personales.

Ejecuta en orden y resume cada resultado en una línea (sin datos personales):

1. `list_products` — 5 productos con costo de proveedor y stock.
2. `list_carriers` — transportadoras habilitadas.
3. `list_statuses` — cuántos estados hay.
4. `search_cities` — BOGOTA, MEDELLIN, CALI, BARRANQUILLA y BUCARAMANGA con `cod_dane`.
5. `quote_shipping(cash_on_delivery=true)` — producto 1975180 a $26.000 hacia BOGOTA, 1 unidad. Muestra tarifas y rechazos literales.
6. `list_orders` — últimos 30 días; reporta solo el conteo.
7. `get_order` — solo si el paso 6 devolvió al menos una orden: detalle sin datos personales. Si no hay órdenes, dilo y omite el paso.
8. `get_customer_fingerprint_profile` — **solo** con el teléfono de una orden propia del paso 6. Si no hay órdenes, omite el paso (no uses números de terceros).

Al final, lista qué tools respondieron con datos y cuáles quedaron sin datos.

---

**Después de la sesión:** si `get_order` y `get_customer_fingerprint_profile` quedaron sin datos, en los textos de la postulación se describen como "integrados, sin datos todavía" (así están redactados en `entrega_privada/textos_entrega.md`). No se declara ningún tool que no aparezca en esta sesión.
