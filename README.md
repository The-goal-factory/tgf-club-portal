# TGF Club Portal

Portal privado de The Goal Factory para que clubes y entrenadores administren rosters y envíen
pedidos de uniformes de equipo. Shopify sigue siendo la fuente de productos, cobros y envíos.

- **Stack:** Next.js (App Router) + Supabase (Postgres, Auth, RLS) + Vercel + Resend.
- **Arquitectura:** monolito modular. Ver [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
- **Entornos:** local (Supabase en Docker) → staging (Vercel + Supabase gratis) → producción (Vercel Pro + Supabase Pro).

## Estructura

```
src/
  app/                   pantallas y rutas
    login/, auth/        inicio de sesión, invitaciones, contraseña
    (portal)/coach/      entrenador
    (portal)/club/       administrador del club
    (portal)/admin/      equipo TGF (incluye actions.ts: aprobar y facturar)
    api/webhooks/shopify webhooks de Shopify (HMAC + idempotencia)
    api/cron/webhooks    reintento de webhooks pendientes (Vercel Cron)
  modules/
    auth/                sesión y roles
    clubs/               clubes, equipos, temporadas, rosters
    catalog/             productos sincronizados y precios por club
    orders/              pedidos de equipo y estados
    shopify/             token, GraphQL con reintentos, draft orders, webhooks
    notifications/       correos de estado
  lib/supabase/          clientes de Supabase (navegador, servidor, admin)
supabase/
  migrations/            tablas, permisos (RLS), reglas de pedidos y sincronización
  tests/                 pruebas de RLS por rol (corren en CI)
  templates/             plantilla local del correo de invitación
  config.toml            Supabase local
  seed.sql               datos de prueba (solo local y staging)
scripts/
  test-db.sh             aplica migraciones + seed y corre las pruebas de RLS
  check-security.mjs     reglas de seguridad estáticas (corre en CI)
```

## 1. Desarrollo local (sin tocar staging)

En tu computadora se trabaja con una base de datos **local** en Docker; nunca con la de staging.

Requisitos: Node.js 20+, Git y [Docker Desktop](https://www.docker.com/products/docker-desktop/) abierto.

```bash
npm install
npm run db:start        # levanta Supabase local y aplica migrations/ + seed.sql
cp .env.example .env.local
```

`npm run db:start` imprime la `API URL`, la `anon key` y la `service_role key` locales: cópialas a
`.env.local`. Luego:

```bash
npm run dev             # http://localhost:3000
```

- Studio local (ver tablas, crear usuarios): http://localhost:54323
- Correos locales (invitaciones): http://localhost:54324
- `npm run db:reset` borra la base local y la reconstruye desde las migraciones y el seed.
- Para cambiar la base de datos: `npx supabase migration new nombre`, escribe el SQL en el archivo
  nuevo, prueba con `npm run db:reset` y súbelo con git. **Nunca edites una migración ya aplicada.**

### Primeros usuarios (local o staging)

Crea tu usuario en Studio (**Authentication → Users → Add user**, con "Auto confirm") y luego en el
SQL Editor:

```sql
update public.profiles set is_tgf_admin = true where email = 'tu-correo@ejemplo.com';

-- Entrenador de Panna FC U12 Boys
insert into public.memberships (user_id, club_id, team_id, role)
select id, '11111111-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000002', 'coach'
from public.profiles where email = 'coach@ejemplo.com';
```

Desde la fase 2, las invitaciones se envían desde el panel de TGF.

## 2. Staging en Supabase

1. En [supabase.com](https://supabase.com) crea la organización **The Goal Factory** y el proyecto
   `tgf-portal-staging` (región US East).
2. Aplica las migraciones **solo con la CLI** (nunca pegando SQL a mano):

   ```bash
   npx supabase login
   npx supabase link --project-ref <ref-del-proyecto>   # el ref está en la URL del dashboard
   npm run db:push                                      # aplica supabase/migrations
   ```

   Para cargar los datos de prueba en staging (solo staging): pega `supabase/seed.sql` en el SQL Editor.
3. **Authentication → Sign In / Providers:** desactiva **Allow new users to sign up**.
4. **Authentication → URL Configuration:** Site URL = la URL de Vercel de staging; agrega
   `http://localhost:3000/**` y `https://<staging>.vercel.app/**` a Redirect URLs.
5. **Authentication → Email Templates → Invite user:** usa el contenido de
   `supabase/templates/invite.html` (enlace a `/auth/confirm?token_hash=...&type=invite`).

### Correos de invitación con Resend (SMTP personalizado)

El servidor de correo incluido en Supabase tiene un límite muy bajo y no sirve para invitar clubes.
Se usa Resend como SMTP:

1. En [resend.com](https://resend.com) agrega el dominio `thegoalfactoryllc.com` y crea los registros
   DNS que pide (SPF/DKIM). **Requiere acceso al DNS del dominio de TGF.**
2. Crea una API key con permiso de envío.
3. En Supabase → **Authentication → Emails → SMTP Settings → Enable custom SMTP**:

   | Campo | Valor |
   | --- | --- |
   | Host | `smtp.resend.com` |
   | Port | `465` |
   | Username | `resend` |
   | Password | la API key de Resend |
   | Sender email | `portal@thegoalfactoryllc.com` |
   | Sender name | `The Goal Factory` |

La misma API key va en `RESEND_API_KEY` para los correos de estado de pedidos.

### Importante: el plan gratis de Supabase se pausa

Un proyecto **Free** se pausa tras **7 días sin actividad**. Un proyecto pausado no responde
(el portal no carga) y se reactiva a mano desde el dashboard en unos minutos.

- **Antes de cada demo:** entra al dashboard de Supabase y revisa que `tgf-portal-staging` esté activo;
  si dice "Paused", pulsa **Restore** con 10–15 minutos de anticipación.
- Si las demos son frecuentes o el cliente prueba por su cuenta, pasa staging a **Pro** durante esas
  semanas. Producción siempre va en Pro (no se pausa).

## 3. Vercel

1. En Vercel (equipo **TGFTEAM**) → **Add New → Project** → importa `The-goal-factory/tgf-club-portal`.
2. **Environment Variables:** las mismas de `.env.local` con los valores de staging, más `CRON_SECRET`.
3. **Deploy**. Cada `git push` a `main` vuelve a desplegar.
4. `vercel.json` registra un Cron diario que reintenta webhooks pendientes (`/api/cron/webhooks`).

## Hosting

El proyecto de Vercel está en el equipo **TGF** (Pro) de The Goal Factory, conectado a este repo
(rama `main` = producción). Supabase pasa a la organización de TGF.

## 4. Shopify

Shopify ya no permite crear apps desde el admin de la tienda; se crean en el **Dev Dashboard**
([guía](https://shopify.dev/docs/apps/build/dev-dashboard/create-apps-using-dev-dashboard)).

1. El dueño de la tienda (o alguien con permiso de desarrollo de apps) crea la app "TGF Club Portal"
   en el Dev Dashboard y la instala en la tienda de TGF.
2. Permisos: `read_products`, `write_draft_orders`, `read_draft_orders`, `read_orders`, `read_fulfillments`.
3. Copia el **Client ID** y el **Client secret** a `SHOPIFY_CLIENT_ID` y `SHOPIFY_CLIENT_SECRET`
   (el client secret también va en `SHOPIFY_WEBHOOK_SECRET`).
4. Webhooks hacia `https://<dominio>/api/webhooks/shopify`: `products/create`, `products/update`,
   `products/delete`, `orders/create`, `orders/updated`, `orders/paid`, `orders/cancelled`,
   `refunds/create`, `fulfillments/create`.
5. En Vercel: `PAYMENTS_MODE=shopify` (apaga el pago de prueba y activa el invoice real) y, si se
   cambia, `TRANSACTION_FEE_PERCENT` (por defecto 3.7).
6. Etiquetas de club: cada producto propio de un club lleva la etiqueta del club en Shopify
   (`clubs.shopify_tag`, p. ej. `club:inter-detroit`). Los productos de TGF (medias, accesorios) no
   llevan etiqueta de club y no suman.

Cómo funciona el conector (`src/modules/shopify`):

- **Token:** client credentials grant; dura 24 h, se guarda en memoria del servidor y se renueva
  10 minutos antes de vencer (o al recibir un 401).
- **Límites:** errores 429 y `THROTTLED` se reintentan con backoff exponencial (hasta 5 intentos).
- **Draft orders (plan Basic):** al aprobar ("Approve & send payment link") se crea el draft order con
  los productos al precio del club congelado + una línea "Transaction fee (3.7%)". Sin envío ni
  impuestos (`taxExempt`). Las tallas enlazadas a una variante de Shopify usan la variante con
  `priceOverride`; las demás van como artículo personalizado. Shopify envía el invoice al club admin
  (o al contacto del pedido si el club no tiene admin). Al pagarse, el webhook pasa el pedido a Confirmed.
- **Ventas en tienda por club:** cada pedido de la tienda se relee de Shopify y se reparte por la
  etiqueta de club de cada producto (precio pagado, sin impuestos ni envío, menos reembolsos;
  cancelados = 0). Va a `individual_order_clubs`. Además, cada artículo con datos de jugador de Zepto
  (número, nombre opcional, property "Team" si el club tiene varios equipos) se liga al jugador de la plantilla
  (`store_sale_players`); lo que no cuadra queda en Admin → Store review y suma en "Purchased this season" y en la base del cashback. Desde
  Cashback, TGF puede importar las ventas pasadas desde una fecha.
- **Webhooks:** HMAC sobre el cuerpo crudo → se guarda el evento primero (único por entrega y por
  evento) → respuesta 200 inmediata → procesamiento después de responder. Los datos más viejos
  nunca pisan a los nuevos (se compara `updated_at`). Productos borrados en Shopify se marcan con
  `deleted_at`; nunca se borran físicamente.

## Seguridad

- Todas las tablas tienen Row Level Security: entrenador → su equipo, admin de club → su club,
  TGF → todo. Reglas en `supabase/migrations/`.
- Qué puede editar o mover un club depende de la tabla `order_status_config`; el trigger
  `team_orders_guard` lo aplica aunque alguien modifique la app.
- La `service_role key` solo se usa en webhooks, el cron de webhooks e invitaciones;
  `scripts/check-security.mjs` falla en CI si aparece en otro lugar.
- Cada server action verifica el rol en el servidor (`requireRole`); el middleware solo renueva la
  sesión y redirige.
- No se usa caché compartido de Next.js (`unstable_cache`, `revalidateTag`) para datos de usuario.
- `.env.local` nunca se sube a GitHub.

## CI

`.github/workflows/ci.yml` corre en cada push:

1. **Migraciones + RLS:** Postgres 16 limpio → todas las migraciones → seed → `supabase/tests/rls.test.sql`
   (TGF, admin de club A, entrenador de club A y entrenador de club B; nadie ve ni edita otro club).
2. **App:** `check-security.mjs`, `typecheck` y `build`.

Para correr las pruebas de base de datos en tu Mac contra una base vacía:
`DATABASE_URL=postgresql://... npm run db:test`.

## Plan de desarrollo

| Fase | Semanas | Estado |
| --- | --- | --- |
| 1. Base: proyecto, base de datos, permisos, login | 1 | ✅ |
| 1b. Auditoría: conector Shopify, webhooks, pagos, pruebas RLS, CI | 1 | ✅ |
| 2. Invitaciones y roles | 2 | Siguiente |
| 3. Panel TGF: clubes, temporadas, equipos | 3–4 | |
| 4. Catálogo desde Shopify y precios por club | 4–5 | |
| 5. Dashboard del entrenador, roster e import CSV | 6–7 | |
| 6. Formulario de pedido | 7–9 | |
| 7. Revisión TGF y exportación | 9–11 | Piloto |
| 8. Shopify: facturas, pagos, pedidos de padres | 12–13 | |
| 9. Estados de producción y correos | 13–14 | |
| 10. Pruebas, ajustes y entrega | 14–16 | Entrega |
