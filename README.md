# TGF Club Portal

Portal privado de The Goal Factory para que clubes y entrenadores administren rosters y envíen
pedidos de uniformes de equipo. Shopify sigue siendo la fuente de productos, cobros y envíos.

- **Stack:** Next.js (App Router) + Supabase (Postgres, Auth, RLS) + Vercel + Resend.
- **Arquitectura:** monolito modular. Ver [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
- **Entornos:** local → staging (Vercel + Supabase gratis) → producción (Vercel Pro + Supabase Pro).

## Estructura

```
src/
  app/                 pantallas y rutas
    login/             inicio de sesión
    auth/              enlaces de invitación y creación de contraseña
    (portal)/coach/    entrenador
    (portal)/club/     administrador del club
    (portal)/admin/    equipo TGF
    api/webhooks/      webhooks de Shopify
  modules/
    auth/              sesión y roles
    clubs/             clubes, equipos, temporadas, rosters
    catalog/           productos sincronizados y precios por club
    orders/            pedidos de equipo y estados
    shopify/           cliente de la API de Shopify y verificación de webhooks
    notifications/     correos de estado
  lib/supabase/        clientes de Supabase (navegador, servidor, admin)
supabase/
  migrations/          tablas, permisos (RLS) y reglas de pedidos
  seed.sql             datos de prueba (solo local y staging)
```

## 1. Correr en tu computadora

Requisitos: Node.js 20 o más nuevo y Git.

```bash
npm install
cp .env.example .env.local   # luego completa los valores (ver paso 2)
npm run dev                  # abre http://localhost:3000
```

## 2. Crear la base de datos de staging en Supabase

1. En [supabase.com](https://supabase.com) crea la organización **The Goal Factory** y un proyecto
   `tgf-portal-staging` (región US East).
2. En **SQL Editor**, pega y ejecuta en este orden:
   1. `supabase/migrations/20261116000001_schema.sql`
   2. `supabase/migrations/20261116000002_security.sql`
   3. `supabase/seed.sql` (datos de ejemplo de York PA FC)
3. En **Project Settings → API** copia la URL, la `anon key` y la `service_role key` a `.env.local`.
4. En **Authentication → Sign In / Providers**: desactiva **Allow new users to sign up**
   (solo se entra por invitación).
5. En **Authentication → URL Configuration**: Site URL = `http://localhost:3000` (en staging,
   la URL de Vercel) y agrega `http://localhost:3000/**` a Redirect URLs.
6. En **Authentication → Email Templates → Invite user**, cambia el enlace por:
   `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite`

### Primeros usuarios

1. **Authentication → Users → Add user → Create new user** para ti (marca "Auto confirm").
2. En SQL Editor, hazte administrador de TGF:

```sql
update public.profiles set is_tgf_admin = true where email = 'tu-correo@ejemplo.com';
```

3. Para probar como entrenador o admin de club, crea otro usuario y asígnalo:

```sql
-- Entrenador de York PA FC U12 Boys
insert into public.memberships (user_id, club_id, team_id, role)
select id, '11111111-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000002', 'coach'
from public.profiles where email = 'coach@ejemplo.com';

-- Administrador de York PA FC
insert into public.memberships (user_id, club_id, role)
select id, '11111111-0000-0000-0000-000000000001', 'club_admin'
from public.profiles where email = 'club@ejemplo.com';
```

Desde la fase 2, las invitaciones se envían desde el panel de TGF.

## 3. Desplegar en Vercel (staging)

1. En Vercel (equipo **TGFTEAM**) → **Add New → Project** → importa `The-goal-factory/tgf-club-portal`.
2. En **Environment Variables** agrega las mismas variables de `.env.local`.
   `NEXT_PUBLIC_SITE_URL` = la URL que te dé Vercel.
3. **Deploy**. Cada `git push` a `main` vuelve a desplegar.
4. Agrega la URL de Vercel en Supabase (Site URL y Redirect URLs).

## 4. Conectar Shopify

Shopify ya no permite crear apps desde el admin; se crean en el **Dev Dashboard**
([guía](https://shopify.dev/docs/apps/build/dev-dashboard/create-apps-using-dev-dashboard)).

1. El dueño de la tienda (o alguien con permiso de desarrollo de apps) crea la app
   "TGF Club Portal" en el Dev Dashboard.
2. Permisos: `read_products`, `write_draft_orders`, `read_draft_orders`, `read_orders`,
   `read_fulfillments`.
3. Se instala en la tienda de TGF y se copian el **Client ID** y el **Client secret** a
   `SHOPIFY_CLIENT_ID` y `SHOPIFY_CLIENT_SECRET`.
4. El portal pide su token solo (dura 24 h y se renueva). En **Overview** del panel TGF
   aparece "Shopify: Connected to …" cuando todo está bien.

## Seguridad

- Cada tabla tiene Row Level Security: un entrenador solo ve su equipo, un admin de club su club
  y TGF todo. Las reglas están en `supabase/migrations/20261116000002_security.sql`.
- Solo TGF puede aprobar, rechazar o avanzar estados; la base de datos lo bloquea aunque alguien
  modifique la app (`team_orders_guard`).
- Cada cambio de estado queda en `order_status_history`.
- La `service_role key` y las credenciales de Shopify viven solo en el servidor. Nunca las
  pongas en variables `NEXT_PUBLIC_`.
- `.env.local` nunca se sube a GitHub (está en `.gitignore`).

## Plan de desarrollo

| Fase | Semanas | Estado |
| --- | --- | --- |
| 1. Base: proyecto, base de datos, permisos, login | 1 | ✅ esta versión |
| 2. Invitaciones y roles | 2 | Siguiente |
| 3. Panel TGF: clubes, temporadas, equipos | 3–4 | |
| 4. Catálogo desde Shopify y precios por club | 4–5 | |
| 5. Dashboard del entrenador, roster e import CSV | 6–7 | |
| 6. Formulario de pedido | 7–9 | |
| 7. Revisión TGF y exportación | 9–11 | Piloto |
| 8. Shopify: draft orders, factura, webhooks, pedidos de padres | 12–13 | |
| 9. Estados de producción y correos | 13–14 | |
| 10. Pruebas, ajustes y entrega | 14–16 | Entrega |
