-- Store sales by club (Dec 2026, agreed with TGF).
--
-- A Shopify store order (parents, fans) can mix products of several clubs with TGF's own items
-- (socks, accessories). Only the products tagged with a club's tag (clubs.shopify_tag, e.g.
-- "club:inter-detroit") count for that club, at the price paid (after discounts, before tax and
-- shipping), minus refunds. Cancelled orders count 0.
--
-- One row per order and club. The portal rewrites an order's rows each time Shopify reports a
-- change (orders/create, orders/updated, orders/paid, orders/cancelled, refunds/create), so the
-- numbers stay net. financial_status and ordered_at are copied here so a club can read its own
-- rows even when the order also holds another club's products.

create table if not exists public.individual_order_clubs (
  shopify_order_id text not null references public.individual_orders (shopify_order_id) on delete cascade,
  club_id uuid not null references public.clubs (id) on delete cascade,
  amount numeric(12,2) not null default 0,
  items integer not null default 0,
  financial_status text,
  ordered_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (shopify_order_id, club_id)
);
create index if not exists individual_order_clubs_club_idx on public.individual_order_clubs (club_id, ordered_at);

alter table public.individual_order_clubs enable row level security;

create policy "tgf admins manage individual_order_clubs" on public.individual_order_clubs
  for all to authenticated using (public.is_tgf_admin()) with check (public.is_tgf_admin());
create policy "club admins read their store sales" on public.individual_order_clubs
  for select to authenticated using (public.is_club_admin(club_id));

-- Shopify fee added to the invoice of a team order (3.5% of the products). Kept apart from
-- total: the cashback base is the products, never the fee.
alter table public.team_orders add column if not exists transaction_fee numeric(10,2);

-- Only TGF (and the service role) set the fee; clubs and coaches cannot change it.
create or replace function public.guard_transaction_fee()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.transaction_fee is distinct from old.transaction_fee
     and not (public.is_tgf_admin() or auth.uid() is null) then
    raise exception 'Only The Goal Factory sets the transaction fee';
  end if;
  return new;
end $$;

drop trigger if exists team_orders_guard_fee on public.team_orders;
create trigger team_orders_guard_fee before update on public.team_orders
  for each row execute function public.guard_transaction_fee();
