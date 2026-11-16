# Arquitectura

## Decisión: monolito modular

Una sola app Next.js desplegada en Vercel, separada por dentro en módulos (`src/modules/*`).
Cada módulo tiene sus consultas y reglas; las pantallas (`src/app`) solo llaman a módulos.
Si algún día un módulo necesita escalar por separado, se puede extraer como servicio sin
rehacer el resto.

Por qué no microservicios: el volumen esperado (decenas de clubes, cientos de usuarios,
cientos de pedidos por temporada) no lo justifica, y multiplicaría el costo de desarrollo y
operación para un equipo de una persona.

## Piezas

```
Entrenador / Admin club / TGF
          │  https
          ▼
   Next.js en Vercel  ──────────────►  Shopify Admin API (Dev Dashboard app)
   (pantallas + server actions)          productos, draft orders, facturas
          │                                   │
          │ RLS por usuario                   │ webhooks (pagado, enviado,
          ▼                                   ▼  pedidos de padres)
   Supabase (Postgres + Auth)  ◄──────  /api/webhooks/shopify
          │
          ▼
   Resend (correos de estado)
```

## Reglas clave

- **Permisos en la base de datos (RLS):** la app nunca filtra "a mano" por club; Postgres solo
  devuelve las filas permitidas para el usuario.
- **Estados de pedido configurables:** qué estados puede editar o fijar un club vive en la tabla
  `order_status_config`; el trigger `team_orders_guard` y `order_is_editable()` la leen. Agregar un
  estado (por ejemplo `club_review`) es un valor de enum + una fila, sin reescribir triggers.
  Aprobar, rechazar y los estados de producción los hace TGF (`modules/orders/status.ts`).
- **Aprobación y pago separados:** al aprobar, TGF elige factura de Shopify (Payment pending)
  o crédito (Confirmed).
- **Precios congelados:** cada línea guarda el precio del club al momento del pedido.
- **Solo productos exclusivos:** el catálogo del portal solo importa productos de Shopify con
  etiqueta de club (`club:<slug>`). Esa misma etiqueta liga los pedidos de padres a su club.
- **Webhooks:** HMAC sobre el cuerpo crudo, el evento se guarda primero (único por entrega y por
  evento), se responde 200 al instante y se procesa con `after()`; un Cron reintenta los pendientes.
  Las funciones de sincronización comparan `updated_at` para que un aviso viejo no pise uno nuevo.
- **Catálogo:** productos y variantes borrados en Shopify se marcan con `deleted_at` (soft delete),
  porque las líneas de pedido históricas los referencian.
- **Service role:** solo webhooks, cron e invitaciones (lo verifica `scripts/check-security.mjs`).
- **Sin caché compartido:** las páginas del portal son dinámicas; no se usa `unstable_cache` ni
  `revalidateTag` con datos que dependen del usuario.
- **Comunicación:** fuera del portal (WhatsApp / correo). El portal solo envía avisos de estado.
