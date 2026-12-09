# Prompt — Completar el Mapa de Rentabilidad COD (solo lectura)

> Úsalo en Claude (o Antigravity) con el conector MCP oficial ya autenticado. Pega la respuesta JSON en la pestaña **6. Conexión MCP → Importar** de la app. La app también genera este prompt con las rutas pendientes exactas (botón **Copiar prompt para cotizar lo pendiente** en la pestaña **1. Mapa COD**).

---

Trabaja en **modo solo lectura**. NO llames `create_order` ni ningún tool de escritura. No consultes ni muestres datos de compradores.

1. Con `search_cities` obtén `id` y `cod_dane` de: BOGOTA, MEDELLIN, CALI, BARRANQUILLA, BUCARAMANGA.
2. Con `list_products` confirma costo de proveedor y precio sugerido de los productos 185920, 459922, 2205369 y 1975180.
3. Ejecuta `quote_shipping` con `cash_on_delivery=true`, 1 unidad, para cada una de estas 8 rutas pendientes (precio de venta = precio sugerido):

| Producto | Ciudades pendientes |
|---|---|
| 185920 Secador 5 en 1 ($119.900) | CALI, BARRANQUILLA |
| 459922 Tensiómetro digital ($79.900) | BOGOTA, BUCARAMANGA |
| 2205369 Fenogreco x100 ($29.000) | BARRANQUILLA, BUCARAMANGA |
| 1975180 Gorra infantil ($26.000) | BARRANQUILLA, BUCARAMANGA |

4. Devuelve **solo** este JSON, sin inventar valores. Si una transportadora rechaza, deja `shipping_cost: null` y copia el mensaje literal en `error`:

```json
{
  "source": "dropi-mcp v0.1.0 - quote_shipping solo lectura",
  "real_quotes": {
    "CALI_185920_119900": {
      "city": "CALI",
      "cod_dane": "76001000",
      "product_id": 185920,
      "retail_price": 119900,
      "supplier_cost": 55000,
      "cash_on_delivery": true,
      "carriers": [
        { "carrier": "ENVIA", "shipping_cost": 0, "insurance": 0, "trajectory": "NACIONAL", "error": null }
      ]
    }
  }
}
```

(El `0` del ejemplo es solo formato: usa la tarifa real que devuelva `quote_shipping`.)
