# Ejemplo de solicitud y resultado (≤ 2.000 caracteres)

> Texto para el formulario (1822 caracteres). Cifras reales de `quote_shipping` salvo donde dice "estimada".

```text
SOLICITUD
"Conéctate al MCP en solo lectura. Arma el Mapa de Rentabilidad COD de mis 4 productos hacia Bogotá, Medellín, Cali, Barranquilla y Bucaramanga con quote_shipping (cash_on_delivery=true). Marca las rutas que pierden y dime qué hacer. Revisa también mis pedidos pendientes. Enmascara datos personales y NO ejecutes create_order."

RESULTADO (datos reales de mi cuenta)
Claude llama list_products, list_carriers, search_cities, quote_shipping y list_orders:

| Ruta | Mejor tarifa COD | Si se entrega | Veredicto |
|---|---|---|---|
| Secador $119.900 → Bogotá | VELOCES $15.447 | $49.454 | Rentable |
| Tensiómetro $79.900 → Barranquilla | ENVIA $18.206 | $33.795 | Rentable (VELOCES no disponible) |
| Fenogreco $29.000 → Medellín | ENVIA $14.346 | $154 | PIERDE: Interrapidísimo rechaza COD < $45.000 |
| Gorra $26.000 → Bogotá | ENVIA $12.848 | −$1.848 | PIERDE aunque se entregue |

"Si se entrega" = precio − costo − flete, antes de comisión.

Recomendación para el fenogreco (estimada con probabilidad de entrega supuesta, porque la cuenta no tiene historial): ganancia esperada −$6.031 por pedido. Punto de equilibrio $36.700. Opciones: subir a $43.000 (+$4.968) o combo ×2 a $58.000 (+$5.009). Si llega un pedido así, Shield COD bloquea el despacho hasta que yo elija.

Pedidos: list_orders devolvió 0 (cuenta nueva). La demo usa pedidos simulados y enmascarados; en ellos detecta direcciones sin torre o apartamento y redacta la pregunta al comprador.

Total: 12 rutas, 58 tarifas, 26 rechazos. Los dos productos baratos pierden en sus 6 rutas; los de ticket alto son rentables en las 6 suyas. Pendiente: 8 de 20 rutas sin cotizar; no se inventan.

Control: cada acción requiere mi aprobación, queda en el historial sin datos personales y abre WhatsApp sin teléfono en el enlace. create_order: bloqueado.
```
