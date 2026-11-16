-- TGF Club Portal: core schema
-- Groups: organization, access, catalog (mirror of Shopify + club pricing), orders.

create extension if not exists pgcrypto;

-- Types -------------------------------------------------------------
create type public.member_role  as enum ('club_admin', 'coach');
create type public.uniform_type as enum ('home', 'away', 'training', 'other');
create type public.order_status as enum (
  'draft', 'submitted', 'changes_requested', 'rejected',
  'payment_pending', 'confirmed', 'in_production',
  'quality_control', 'shipped', 'delivered'
);

-- updated_at helper ------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ORGANIZATION ------------------------------------------------------
create table public.clubs (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  slug          text unique not null,
  short_name    text,
  color         text,                 -- brand color, e.g. '#B3202A'
  logo_url      text,
  shopify_tag   text unique,          -- product tag that links parent orders, e.g. 'club:york-pa-fc'
  contact_email text,
  phone         text,
  status        text not null default 'active' check (status in ('active', 'inactive')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.seasons (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references public.clubs on delete cascade,
  name       text not null,           -- '2027', 'Fall 2027'
  starts_on  date,
  ends_on    date,
  is_current boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index seasons_one_current_per_club on public.seasons (club_id) where is_current;

create table public.teams (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references public.clubs on delete cascade,
  season_id  uuid references public.seasons on delete set null,
  name       text not null,           -- 'U12 Boys'
  age_group  text,                    -- 'U12'
  gender     text,
  created_at timestamptz not null default now()
);
create index teams_club_idx on public.teams (club_id);

create table public.players (
  id            uuid primary key default gen_random_uuid(),
  team_id       uuid not null references public.teams on delete cascade,
  first_name    text not null,
  last_name     text not null,
  jersey_number int check (jersey_number between 0 and 999),
  jersey_size   text,                 -- saved sizes prefill new orders
  shorts_size   text,
  socks_size    text,
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
create index players_team_idx on public.players (team_id);
-- Repeated numbers are allowed in the roster; the order review warns about them.

-- ACCESS ------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users on delete cascade,
  full_name    text,
  email        text not null,
  phone        text,
  is_tgf_admin boolean not null default false,
  created_at   timestamptz not null default now()
);

create table public.memberships (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles on delete cascade,
  club_id    uuid not null references public.clubs on delete cascade,
  team_id    uuid references public.teams on delete cascade,   -- null = whole club
  role       public.member_role not null,
  created_at timestamptz not null default now(),
  check (role = 'club_admin' or team_id is not null)            -- a coach always has a team
);
create unique index memberships_unique on public.memberships
  (user_id, club_id, coalesce(team_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index memberships_user_idx on public.memberships (user_id);

create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  full_name   text,
  club_id     uuid not null references public.clubs on delete cascade,
  team_id     uuid references public.teams on delete cascade,
  role        public.member_role not null,
  invited_by  uuid references public.profiles on delete set null,
  expires_at  timestamptz not null default now() + interval '14 days',
  accepted_at timestamptz,
  created_at  timestamptz not null default now()
);
create index invitations_email_idx on public.invitations (lower(email));

-- CATALOG (mirror of Shopify + club prices) -------------------------
create table public.products (
  id                 uuid primary key default gen_random_uuid(),
  shopify_product_id bigint unique,
  title              text not null,
  product_type       text,
  image_url          text,
  tags               text[] not null default '{}',
  synced_at          timestamptz
);

create table public.product_variants (
  id                 uuid primary key default gen_random_uuid(),
  product_id         uuid not null references public.products on delete cascade,
  shopify_variant_id bigint unique,
  size               text,
  color              text,
  sku                text,
  base_price         numeric(10,2)
);
create index product_variants_product_idx on public.product_variants (product_id);

create table public.club_catalog_items (
  id             uuid primary key default gen_random_uuid(),
  club_id        uuid not null references public.clubs on delete cascade,
  team_id        uuid references public.teams on delete cascade,   -- null = whole club
  product_id     uuid not null references public.products on delete cascade,
  club_price     numeric(10,2) not null check (club_price >= 0),
  uniform_type   public.uniform_type,
  personalizable boolean not null default true,                    -- accepts name and number
  active         boolean not null default true
);
create unique index club_catalog_items_unique on public.club_catalog_items
  (club_id, product_id, coalesce(team_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table public.club_catalog_variants (                         -- sizes/colors approved for the club
  catalog_item_id uuid not null references public.club_catalog_items on delete cascade,
  variant_id      uuid not null references public.product_variants on delete cascade,
  primary key (catalog_item_id, variant_id)
);

-- ORDERS ------------------------------------------------------------
create table public.team_orders (
  id                      uuid primary key default gen_random_uuid(),
  order_number            bigint generated always as identity (start with 1001) unique,
  title                   text not null,
  club_id                 uuid not null references public.clubs,
  team_id                 uuid not null references public.teams,
  season_id               uuid references public.seasons,
  created_by              uuid not null references public.profiles,
  status                  public.order_status not null default 'draft',
  contact_name            text,
  contact_email           text,
  contact_phone           text,
  requested_delivery_date date,
  notes                   text,
  tgf_comment             text,       -- reason for rejection or requested changes
  total                   numeric(10,2) not null default 0,
  shopify_draft_order_id  text,       -- GraphQL gid
  shopify_order_id        text,
  invoice_url             text,
  tracking_number         text,
  submitted_at            timestamptz,
  approved_at             timestamptz,
  approved_by             uuid references public.profiles,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create index team_orders_club_idx on public.team_orders (club_id);
create index team_orders_team_idx on public.team_orders (team_id);
create index team_orders_status_idx on public.team_orders (status);
create trigger team_orders_updated_at before update on public.team_orders
  for each row execute function public.set_updated_at();

create table public.team_order_lines (
  id              uuid primary key default gen_random_uuid(),
  team_order_id   uuid not null references public.team_orders on delete cascade,
  player_id       uuid references public.players on delete set null,
  player_name     text not null,      -- copied at order time
  jersey_number   int,
  catalog_item_id uuid not null references public.club_catalog_items,
  variant_id      uuid references public.product_variants,  -- the size
  quantity        int not null default 1 check (quantity > 0),
  unit_price      numeric(10,2) not null check (unit_price >= 0),  -- frozen price
  notes           text
);
create index team_order_lines_order_idx on public.team_order_lines (team_order_id);

create table public.order_status_history (
  id            uuid primary key default gen_random_uuid(),
  team_order_id uuid not null references public.team_orders on delete cascade,
  from_status   public.order_status,
  to_status     public.order_status not null,
  changed_by    uuid references public.profiles,
  comment       text,
  notified_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (team_order_id);

create table public.individual_orders (   -- parent orders from Shopify (webhook)
  shopify_order_id   text primary key,
  club_id            uuid references public.clubs on delete set null,  -- resolved by product tag
  order_name         text,                                             -- '#1045'
  customer_email     text,
  total              numeric(10,2),
  financial_status   text,
  fulfillment_status text,
  created_at         timestamptz
);
create index individual_orders_club_idx on public.individual_orders (club_id);

create table public.webhook_events (      -- idempotency for Shopify webhooks
  id           text primary key,          -- X-Shopify-Webhook-Id
  topic        text not null,
  payload      jsonb not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz
);

-- New auth user -> profile ------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', ''))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
