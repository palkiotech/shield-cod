# Ejemplo de Solicitud y Resultado Esperado (≤2.000 caracteres)

## Solicitud
"Conecta al MCP de Dropi en solo lectura. Audita mis pedidos pendientes en Colombia, cotiza envío COD con quote_shipping por ruta, calcula la Ganancia esperada (MEAR), bloquea cualquier pedido que pierda dinero proponiendo precio o combo, y redacta la pregunta para corregir direcciones incompletas. Enmascara todo PII y NO ejecutes create_order sin mi aprobación."

## Resultado esperado (enmascarado + HITL)
Shield COD consulta `list_orders` (`address_validation`), `list_products`, `search_cities`, `list_carriers` y `quote_shipping(cash_on_delivery=true)`:

| Pedido | Ciudad / Dirección | Riesgo dir. | Ganancia esperada (tarifa real) | Acción HITL |
|---|---|---|---|---|
| ORD-SC-1041 | Bogotá · Conjunto Cedros | ALTO (`Failed validation`) | VELOCES: flete \$15.447 · P_e 68% · +\$21.604 | Pedir torre y apto antes de despachar |
| ORD-SC-1043 | Bucaramanga · Cabecera | BAJO | ENVIA: flete \$20.006 · P_e 84% · +\$27.963 | Lista para aprobar |
| ORD-SC-1045 | Medellín · Laureles (\$29k) | BAJO | **BLOQUEADO** (-\$7.164 Envía; Interrapidísimo rechaza COD <\$45k) | Subir a \$45.000 (+\$4.778), combo x2 (+\$3.324) o detener envío |

- **Pregunta sugerida (ORD-SC-1041):** *"¡Hola! Antes de despachar tu pedido #ORD-SC-1041 (Secador 5 en 1) hacia Bogotá, ¿nos confirmas torre y apartamento para asegurar entrega sin retrasos?"*
- **Salida segura:** al pulsar **[Aprobar, guardar y abrir WhatsApp]**, registra la decisión en el Historial HITL (0% PII) y abre `https://wa.me/?text=...` sin teléfono expuesto.
- **Resumen:** 5 de 6 pedidos con alerta antes de enviar; impacto proyectado de **70 a 79 entregadas por cada 100 (-31% devoluciones)**. `create_order` permanece bloqueado hasta confirmación expresa.
