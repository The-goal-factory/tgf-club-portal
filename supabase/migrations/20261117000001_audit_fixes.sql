-- Audit fixes (2026-11-17)
-- 1. Order statuses become data: what a club can edit or set lives in order_status_config,
--    so a new status (e.g. club_review) is added with one enum value + one row, no trigger rewrite.
-- 2. Payment tracking on team_orders (Shopify draft order / invoice / terms).
-- 3. Soft delete + Shopify updated_at on the catalog mirror (order lines keep their references).
-- 4. Webhook idempotency on delivery id and event id, plus retry bookkeeping.
-- 5. Ordered upserts for webhook data (stale payloads never overwrite newer ones).

-- 1. Configurable order statuses ---------------------------------------------
create table public.order_status_config (
  status        public.order_status primary key,
  club_can_edit boolean not null default false,  -- coach/club admin may edit the order and its lines
  club_can_set  boolean not null default false,  -- coach/club admin may move an order INTO this status
  sort_order    int not null
);

insert into public.order_status_config (status, club_can_edit, club_can_set, sort_order) values
  ('draft',             true,  true,  10),
  ('submitted',         false, true,  20),
  ('changes_requested', true,  false, 30),
  ('rejected',          false, false, 40),
  ('payment_pending',   false, false, 50),
  ('confirmed',         false, false, 60),
  ('in_production',     false, false, 70),
  ('quality_control',   false, false, 80),
  ('shipped',           false, false, 90),
  ('delivered',         false, false, 100);

-- To add club_review later (decision pending with the client):
--   alter type public.order_status add value 'club_review' after 'submitted';
--   insert into public.order_status_config values ('club_review', false, true, 25);
-- (and give club admins the transition in modules/orders/status.ts). No trigger changes needed.

alter table public.order_status_config enable row level security;
create policy "signed-in users read status config" on public.order_status_config
  for select to authenticated using (true);
create policy "tgf admins manage status config" on public.order_status_config
  for all to authenticated using (public.is_tgf_admin()) with check (public.is_tgf_admin());

create or replace function public.status_club_can_edit(s public.order_status) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select c.club_can_edit from public.order_status_config c where c.status = s), false)
$$;

create or replace function public.status_club_can_set(s public.order_status) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select c.club_can_set from public.order_status_config c where c.status = s), false)
$$;

create or replace function public.order_is_editable(o uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team_orders x
    where x.id = o
      and public.can_see_team(x.team_id)
      and (public.is_tgf_admin() or public.status_club_can_edit(x.status))
  )
$$;

drop policy "members edit open orders" on public.team_orders;
create policy "members edit open orders" on public.team_orders
  for update to authenticated
  using (public.can_see_team(team_id) and public.status_club_can_edit(status))
  with check (public.can_see_team(team_id) and (public.status_club_can_edit(status) or public.status_club_can_set(status)));

drop policy "members delete drafts" on public.team_orders;
create policy "members delete drafts" on public.team_orders
  for delete to authenticated using (public.can_see_team(team_id) and status = 'draft');

-- 2. Payment tracking -------------------------------------------------------
alter table public.team_orders
  add column payment_method     text check (payment_method in ('invoice', 'terms')),
  add column payment_status     text not null default 'unpaid'
    check (payment_status in ('unpaid', 'authorized', 'partially_paid', 'paid', 'partially_refunded', 'refunded', 'voided')),
  add column invoice_sent_at    timestamptz,
  add column paid_at            timestamptz,
  add column amount_paid        numeric(10,2),
  add column payment_due_date   date,
  add column shopify_updated_at timestamptz;   -- updated_at of the last Shopify payload applied

create index team_orders_shopify_order_idx on public.team_orders (shopify_order_id);
create index team_orders_draft_idx on public.team_orders (shopify_draft_order_id);

-- Guard now reads the status config and also protects the payment fields.
create or replace function public.guard_team_order_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_tgf_admin() or auth.uid() is null then
    return new;  -- TGF admins and the service role (webhooks) may change anything
  end if;

  if new.status is distinct from old.status and not public.status_club_can_set(new.status) then
    raise exception 'Only The Goal Factory can move an order to %', new.status;
  end if;

  if new.club_id is distinct from old.club_id
     or new.team_id is distinct from old.team_id
     or new.created_by is distinct from old.created_by
     or new.tgf_comment is distinct from old.tgf_comment
     or new.shopify_draft_order_id is distinct from old.shopify_draft_order_id
     or new.shopify_order_id is distinct from old.shopify_order_id
     or new.invoice_url is distinct from old.invoice_url
     or new.tracking_number is distinct from old.tracking_number
     or new.approved_at is distinct from old.approved_at
     or new.approved_by is distinct from old.approved_by
     or new.payment_method is distinct from old.payment_method
     or new.payment_status is distinct from old.payment_status
     or new.invoice_sent_at is distinct from old.invoice_sent_at
     or new.paid_at is distinct from old.paid_at
     or new.amount_paid is distinct from old.amount_paid
     or new.payment_due_date is distinct from old.payment_due_date
     or new.shopify_updated_at is distinct from old.shopify_updated_at then
    raise exception 'These order fields can only be changed by The Goal Factory';
  end if;

  if new.status = 'submitted' and old.status <> 'submitted' then
    new.submitted_at = now();
  end if;
  return new;
end $$;

-- 3. Catalog mirror: soft delete + ordering ---------------------------------
alter table public.products
  add column deleted_at         timestamptz,
  add column shopify_updated_at timestamptz;

alter table public.product_variants
  add column title      text,
  add column deleted_at timestamptz;

alter table public.individual_orders
  add column shopify_updated_at timestamptz;

-- 4. Webhook idempotency -------------------------------------------------------
alter table public.webhook_events
  add column event_id     text,          -- X-Shopify-Event-Id (shared by deliveries of one merchant action)
  add column shop_domain  text,
  add column triggered_at timestamptz,   -- X-Shopify-Triggered-At
  add column attempts     int not null default 0,
  add column last_error   text;
-- id (primary key) = X-Shopify-Webhook-Id, unique per delivery.
create unique index webhook_events_event_topic_uniq on public.webhook_events (event_id, topic)
  where event_id is not null;
create index webhook_events_pending_idx on public.webhook_events (received_at) where processed_at is null;

-- 5. Ordered upserts (called only by the server with the service role) ------

-- Products from products/create and products/update. Only club-tagged products live in the portal.
create or replace function public.sync_shopify_product(p jsonb) returns text
language plpgsql set search_path = public as $$
declare
  v_updated timestamptz := (p ->> 'updated_at')::timestamptz;
  v_tags    text[] := coalesce(array(select jsonb_array_elements_text(p -> 'tags')), '{}');
  v_tagged  boolean := exists (select 1 from unnest(v_tags) t where t like 'club:%');
  v_id      uuid;
  v_current timestamptz;
begin
  select id, shopify_updated_at into v_id, v_current
  from products where shopify_product_id = (p ->> 'shopify_product_id')::bigint;

  if v_id is not null and v_current is not null and v_updated <= v_current then
    return 'stale';
  end if;

  if v_id is null then
    if not v_tagged then return 'ignored'; end if;  -- not a club product and never imported
    insert into products (shopify_product_id, title, product_type, image_url, tags, synced_at, shopify_updated_at)
    values ((p ->> 'shopify_product_id')::bigint, p ->> 'title', p ->> 'product_type', p ->> 'image_url',
            v_tags, now(), v_updated)
    returning id into v_id;
  else
    update products set
      title = p ->> 'title', product_type = p ->> 'product_type', image_url = p ->> 'image_url',
      tags = v_tags, synced_at = now(), shopify_updated_at = v_updated,
      deleted_at = case when v_tagged then null else coalesce(deleted_at, now()) end
    where id = v_id;
  end if;

  if not v_tagged then
    update product_variants set deleted_at = coalesce(deleted_at, now()) where product_id = v_id;
    return 'untagged';
  end if;

  insert into product_variants (product_id, shopify_variant_id, title, size, color, sku, base_price, deleted_at)
  select v_id, (v ->> 'shopify_variant_id')::bigint, v ->> 'title', v ->> 'size', v ->> 'color', v ->> 'sku',
         (v ->> 'price')::numeric, null
  from jsonb_array_elements(p -> 'variants') v
  on conflict (shopify_variant_id) do update set
    product_id = excluded.product_id, title = excluded.title, size = excluded.size, color = excluded.color,
    sku = excluded.sku, base_price = excluded.base_price, deleted_at = null;

  -- Variants removed in Shopify: soft delete (order lines keep pointing at them).
  update product_variants set deleted_at = coalesce(deleted_at, now())
  where product_id = v_id
    and shopify_variant_id is not null
    and shopify_variant_id not in (
      select (v ->> 'shopify_variant_id')::bigint from jsonb_array_elements(p -> 'variants') v
    );

  return 'synced';
end $$;

-- products/delete: soft delete, never a physical delete.
create or replace function public.soft_delete_shopify_product(p_shopify_product_id bigint, p_triggered_at timestamptz)
returns text language plpgsql set search_path = public as $$
declare v_id uuid;
begin
  update products set deleted_at = coalesce(deleted_at, now()),
                      shopify_updated_at = greatest(coalesce(shopify_updated_at, p_triggered_at), p_triggered_at)
  where shopify_product_id = p_shopify_product_id
    and (shopify_updated_at is null or p_triggered_at >= shopify_updated_at)
  returning id into v_id;
  if v_id is null then return 'stale_or_missing'; end if;
  update product_variants set deleted_at = coalesce(deleted_at, now()) where product_id = v_id;
  return 'deleted';
end $$;

-- Parent orders (orders/create, orders/updated, orders/paid) that are not team orders.
create or replace function public.upsert_individual_order(p jsonb) returns text
language plpgsql set search_path = public as $$
declare
  v_club uuid;
  v_rows int;
begin
  -- The club comes from the club tag of the products in the order.
  select c.id into v_club
  from products pr
  join clubs c on c.shopify_tag = any (pr.tags)
  where pr.shopify_product_id in (select (x)::bigint from jsonb_array_elements_text(p -> 'product_ids') x)
  limit 1;

  insert into individual_orders as io
    (shopify_order_id, club_id, order_name, customer_email, total, financial_status, fulfillment_status,
     created_at, shopify_updated_at)
  values (p ->> 'shopify_order_id', v_club, p ->> 'order_name', p ->> 'customer_email', (p ->> 'total')::numeric,
          p ->> 'financial_status', p ->> 'fulfillment_status', (p ->> 'created_at')::timestamptz,
          (p ->> 'updated_at')::timestamptz)
  on conflict (shopify_order_id) do update set
    club_id = coalesce(excluded.club_id, io.club_id),
    order_name = excluded.order_name, customer_email = excluded.customer_email, total = excluded.total,
    financial_status = excluded.financial_status, fulfillment_status = excluded.fulfillment_status,
    shopify_updated_at = excluded.shopify_updated_at
  where io.shopify_updated_at is null or excluded.shopify_updated_at > io.shopify_updated_at;

  get diagnostics v_rows = row_count;
  return case when v_rows = 0 then 'stale' else 'upserted' end;
end $$;

-- A Shopify order that came from a team order's draft: payment status, never older data.
create or replace function public.apply_shopify_order_to_team_order(p jsonb) returns text
language plpgsql set search_path = public as $$
declare
  v_status text := p ->> 'payment_status';
  v_rows int;
begin
  update team_orders t set
    shopify_order_id   = p ->> 'shopify_order_id',
    payment_status     = v_status,
    amount_paid        = coalesce((p ->> 'amount_paid')::numeric, t.amount_paid),
    paid_at            = case when v_status = 'paid' and t.paid_at is null then now() else t.paid_at end,
    shopify_updated_at = (p ->> 'updated_at')::timestamptz,
    status             = case when v_status = 'paid' and t.status = 'payment_pending' then 'confirmed'::order_status
                              else t.status end
  where t.id = (p ->> 'team_order_id')::uuid
    and (t.shopify_updated_at is null or (p ->> 'updated_at')::timestamptz > t.shopify_updated_at);
  get diagnostics v_rows = row_count;
  return case when v_rows = 0 then 'stale_or_missing' else 'applied' end;
end $$;

-- Fulfillment created in Shopify: tracking number and Shipped.
create or replace function public.apply_shopify_fulfillment(p_shopify_order_id text, p_tracking text)
returns text language plpgsql set search_path = public as $$
declare v_rows int;
begin
  update team_orders set
    tracking_number = coalesce(p_tracking, tracking_number),
    status = case when status in ('confirmed', 'in_production', 'quality_control') then 'shipped'::order_status
                  else status end
  where shopify_order_id = p_shopify_order_id;
  get diagnostics v_rows = row_count;
  return case when v_rows = 0 then 'not_a_team_order' else 'applied' end;
end $$;

-- Only the service role may run the sync functions.
revoke execute on function public.sync_shopify_product(jsonb) from public, anon, authenticated;
revoke execute on function public.soft_delete_shopify_product(bigint, timestamptz) from public, anon, authenticated;
revoke execute on function public.upsert_individual_order(jsonb) from public, anon, authenticated;
revoke execute on function public.apply_shopify_order_to_team_order(jsonb) from public, anon, authenticated;
revoke execute on function public.apply_shopify_fulfillment(text, text) from public, anon, authenticated;
grant execute on function public.sync_shopify_product(jsonb) to service_role;
grant execute on function public.soft_delete_shopify_product(bigint, timestamptz) to service_role;
grant execute on function public.upsert_individual_order(jsonb) to service_role;
grant execute on function public.apply_shopify_order_to_team_order(jsonb) to service_role;
grant execute on function public.apply_shopify_fulfillment(text, text) to service_role;
