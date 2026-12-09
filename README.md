# Shield COD — Control Operativo de Despachos con IA + MCP

**Título oficial:** `Shield COD: IA+MCP que previene devoluciones y rescata novedades a tiempo`

Aplicación web estática + instrucciones de agente MCP diseñada para **aumentar las órdenes entregadas contra entrega (COD)** mediante control preventivo, cálculo de **Ganancia esperada (MEAR)** con tarifas reales, **bloqueo automático de pedidos que pierden dinero** y rescate priorizado de novedades — **siempre bajo aprobación humana (HITL)**.

---

## Qué resuelve Shield COD

1. **1. Antes de enviar (Prevención + Rentabilidad):**
   - Audita direcciones colombianas (`list_orders` con filtro `address_validation`) para detectar falta de placa, barrio o torre/apartamento antes de generar guía.
   - Compara las transportadoras habilitadas con **tarifas reales de `quote_shipping`** y calcula la **Ganancia esperada (Margen Esperado Ajustado al Riesgo — MEAR)** descontando el doble flete de devolución y usando la señal oficial de `get_customer_fingerprint_profile`.
   - **Bloquea pedidos con margen negativo** y propone soluciones calculadas al instante (**subir precio**, **vender combo** o **detener envío**).
2. **2. Novedades (Rescate por reloj):**
   - Prioriza pedidos en tránsito por horas restantes antes de retorno a origen y genera doble salida asistida: **mensaje al comprador** y **nota técnica** para la transportadora.
   - Al hacer clic en **Aprobar, guardar y abrir WhatsApp**, registra la decisión en el historial y abre `https://wa.me/?text=...` con el mensaje revisado (**cero teléfono expuesto en la URL**).
3. **3. Resultados (Impacto estimado):**
   - Simulador interactivo con supuestos editables: **de 70 a 79 entregas por cada 100 pedidos** (**31 % menos devoluciones**: de 30 a ~21) + ahorro estimado en doble flete.
4. **4. Historial HITL:**
   - Bitácora auditable solo en memoria de sesión (recomendación IA vs. decisión humana, exportable a CSV y JSON, **cero base de datos de compradores**).
5. **5. Conexión MCP & Multi-Modelo:**
   - Importador de JSON enmascarado desde cualquier asistente MCP + matriz oficial **Real vs. Simulado** + selector de IA sin suscripción obligatoria (**IA Local \$0**, **Gemini Free API** o **Claude API**).

---

## Cómo vincularlo a tu propia cuenta Dropi y tu IA (2 minutos)

Cualquier usuario puede descargar este repositorio y conectarlo a **su propia cuenta de Dropi** y **su propio asistente (Claude, Antigravity o Gemini)**:

1. **Conecta el MCP oficial de Dropi (una sola vez):**
   - En **Claude.ai / Claude Desktop**, agrega el conector remoto `https://mcp.dropi.co/mcp` (o copia la configuración de [`mcp.example.json`](./mcp.example.json) en tu cliente MCP) e inicia sesión OAuth con tu cuenta de Dropi.
2. **Carga las instrucciones del agente (una sola vez):**
   - Copia el contenido de [`prompts/shield_cod_mcp_system_prompt.md`](./prompts/shield_cod_mcp_system_prompt.md) como instrucciones de tu Proyecto en Claude o regla en Antigravity.
3. **Usa Shield COD cada día:**
   - Pídele a tu asistente: *"Ejecuta Shield COD sobre mis pedidos pendientes de hoy en formato JSON enmascarado"*.
   - Pega la salida en la pestaña **`5. Conexión MCP`** y haz clic en **"Cargar pedidos en la app"**.
   - *(Opcional)* Pulsa **`IA Local · $0`** arriba a la derecha si quieres conectar tu API key gratuita de **Gemini** o **Claude** en memoria de sesión.

---

## Cómo ejecutar en local o publicar en GitHub Pages

### En local
```bash
npx serve .
# o con Python:
python -m http.server 8080
```
Abre `http://localhost:8080` (funciona en ventana de incógnito sin API keys ni backend).

### En GitHub Pages (gratis)
1. Sube esta carpeta `shield-cod/` a un repositorio público nuevo y exclusivo (ej. `palkiotech/shield-cod`).
2. En GitHub ve a **Settings → Pages → Build and deployment → Deploy from a branch (`main` / `/ (root)`)**.
3. Tu enlace público quedará activo en `https://palkiotech.github.io/shield-cod/`.

---

## Estructura organizada del repositorio

```text
shield-cod/
├── index.html                           # Aplicación web Shield COD (entrada GitHub Pages)
├── mcp.example.json                     # Plantilla lista para conectar https://mcp.dropi.co/mcp
├── README.md                            # Guía de uso, conexión MCP y despliegue
├── .gitignore                           # Protege contra fuga de .env, tokens y secretos
├── assets/
│   └── styles.css                       # Sistema visual semántico azul/rojo/ámbar/verde
├── src/
│   ├── app.js                           # Interfaz en 5 pestañas, flujo HITL y WhatsApp seguro
│   ├── ai/
│   │   └── providerAdapter.js           # Motor multi-modelo: Local $0 | Gemini Free | Claude API
│   ├── engine/
│   │   ├── addressAuditor.js            # Auditor geográfico de direcciones en Colombia
│   │   ├── mearRouter.js                # Ganancia esperada (MEAR) + soluciones precio/combo
│   │   ├── noveltyRadar.js              # Priorización por reloj límite + doble salida
│   │   ├── impactModel.js               # Modelo de impacto (entregas y % menos devoluciones)
│   │   └── maskPrivacy.js               # Enmascarado PII + enlaces wa.me/?text=... seguros
│   └── data/
│       ├── realQuotesSnapshot.json      # Productos, ciudades DANE y tarifas REALES (quote_shipping)
│       └── anchoredOrdersDemo.json      # Lote SIMULADO enmascarado anclado en datos reales
├── prompts/
│   ├── shield_cod_mcp_system_prompt.md  # Prompt maestro para Claude / Antigravity / Gemini
│   ├── schema_json_salida.json          # Contrato JSON enmascarado MCP → App
│   └── ejemplo_solicitud_resultado.md   # Ejemplo listo para el formulario (≤2.000 car.)
└── docs/
    ├── matriz_real_vs_simulado.md       # Inventario de 11 tools MCP y tabla Real vs. Simulado
    └── modelo_impacto_35.csv            # Hoja de cálculo auditable del modelo de impacto
```

---

## Privacidad y cumplimiento
- **Cero marca Dropi** en el nombre, logotipo o interfaz.
- **Cero base de datos de compradores:** toda información está enmascarada y el historial HITL vive únicamente en memoria de sesión.
- **Control humano obligatorio:** `create_order` permanece bloqueado sin confirmación expresa por operación.
