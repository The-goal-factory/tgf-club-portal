# Fase 1 · Arranque

Objetivo: dejar el entorno listo y conectado de punta a punta, para que las fases siguientes
solo agreguen funcionalidad. Ver la arquitectura completa en [ARCHITECTURE.md](ARCHITECTURE.md).

## Cómo encajan las piezas

- **Pantallas** (`src/app/(portal)/admin`, `/club`, `/coach`): muestran datos y llaman a un módulo.
  No contienen reglas de negocio.
- **Módulos** (`src/modules/*`): reglas del negocio y verificación de rol en el servidor.
- **Clientes externos**: Supabase (`src/lib/supabase`), Shopify (`src/modules/shopify`),
  Resend (`src/modules/notifications`). Son el único código que habla con servicios externos.
- **Supabase**: base de datos, login, invitaciones y RLS (segunda barrera de permisos).
- **Shopify**: el portal crea draft orders y facturas; Shopify avisa por webhooks
  (`/api/webhooks/shopify`). Los padres siguen comprando en la tienda como hoy.
- **Resend**: correos de la app y SMTP personalizado de Supabase Auth.
- **GitHub → Vercel**: cada push corre el CI (`.github/workflows/ci.yml`) y despliega staging.

## Entornos

| Entorno | App | Base de datos |
|---|---|---|
| Local | `npm run dev` | `supabase start` (Docker, base propia) |
| Staging | Vercel, equipo TGFTEAM | `tgf-portal-staging` |
| Producción | Vercel Pro, `portal.thegoalfactoryllc.com` | `tgf-portal-prod` (antes del piloto) |

Las migraciones llegan a staging y producción **solo por CLI** (`npm run db:push`), nunca editando
el esquema a mano en el panel de Supabase.

## Pasos

### 1. Repo y CI en verde
- [x] Estructura de monolito modular (pantallas → módulos → clientes externos)
- [x] CI con migraciones, pruebas de RLS, chequeo de seguridad, typecheck y build
- [ ] CI en verde en `main` (tipos de cookies en `src/lib/supabase`)
- [ ] `.env.example` con todas las llaves y sin valores reales

### 2. Supabase
- [ ] Local separado de staging con `supabase start` + `npm run db:reset` (aplica migraciones y seed)
- [ ] Staging con las migraciones aplicadas por CLI
- [ ] Panna FC y Santa Cruz FC del seed visible en local
- Listo cuando: las tablas y políticas RLS existen en ambos entornos y `npm run db:test` pasa.

### 3. Vercel
- [ ] Proyecto ligado al repo con las variables de entorno de staging
- [ ] URL de vista previa por cada pull request
- Listo cuando: la URL de staging abre `/login`.

### 4. Resend
- [ ] Dominio `thegoalfactoryllc.com` verificado (registros SPF y DKIM en el DNS)
- [ ] Resend configurado como SMTP personalizado de Supabase Auth
- Listo cuando: llega un correo de invitación real sin caer en spam.

### 5. App de Shopify (Dev Dashboard)
- [ ] App creada con permisos mínimos (leer productos, escribir draft orders, leer pedidos)
- [ ] App instalada en la tienda
- [ ] `SHOPIFY_CLIENT_ID` / `SHOPIFY_CLIENT_SECRET` en Vercel y `.env.local`
- [ ] Token por client credentials con renovación automática (vence cada 24 h)
- Listo cuando: un script de prueba lee el nombre de la tienda y un producto.

### 6. Diseño base
- [x] Layout del portal, menú lateral y componentes compartidos (`src/components`)
- [ ] Revisar colores y tipografía contra el prototipo

## Dependencias externas

- Permiso para instalar la app de Shopify en la tienda (cuenta de staff, no dueño).
- Acceso al DNS de `thegoalfactoryllc.com` (Resend ahora, subdominio del portal después).
- Respuestas pendientes del cliente; la más importante es quién paga el pedido de equipo,
  porque define la integración con Shopify de la fase 8.
