-- Row level security tests by role. Run after the migrations and seed (see scripts/test-db.sh).
-- Roles: TGF admin, club A admin (Panna FC), coach of club A (Panna U12 Boys), coach of club B (Santa Cruz U13 Girls).
-- Every check raises an exception on failure, so psql exits non-zero and CI fails.
\set ON_ERROR_STOP on
\pset tuples_only on
\pset format unaligned

create schema if not exists tests;

create or replace function tests.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'ok - %', label;
end $$;

-- Runs a statement that must be rejected (exception) by RLS, a trigger or a grant.
create or replace function tests.denied(stmt text, label text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok - % (denied: %)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % (statement was allowed)', label;
end $$;

-- Runs an UPDATE/DELETE that must silently affect 0 rows (row hidden by RLS).
create or replace function tests.no_rows(stmt text, label text) returns void language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: % (% rows affected)', label, n; end if;
  raise notice 'ok - %', label;
end $$;

grant usage on schema tests to authenticated, service_role;
grant execute on all functions in schema tests to authenticated, service_role;

-- Fixtures (as superuser) ------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'ops@tgf.test',      '{"full_name":"TGF Ops"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'admin@york.test',   '{"full_name":"York Admin"}'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'coach@york.test',   '{"full_name":"York Coach"}'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'coach@lanc.test',   '{"full_name":"Lancaster Coach"}');

update public.profiles set is_tgf_admin = true where id = 'aaaaaaaa-0000-0000-0000-000000000001';

insert into public.memberships (user_id, club_id, team_id, role) values
  ('aaaaaaaa-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', null, 'club_admin'),
  ('aaaaaaaa-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000002', 'coach'),
  ('aaaaaaaa-0000-0000-0000-000000000004', '11111111-0000-0000-0000-000000000002', '33333333-0000-0000-0000-000000000004', 'coach');

insert into public.players (id, team_id, first_name, last_name, jersey_number)
values ('99999999-0000-0000-0000-000000000004', '33333333-0000-0000-0000-000000000004', 'Lancaster', 'Player', 9);

-- One order per club, created as superuser.
insert into public.team_orders (id, title, club_id, team_id, created_by, status) values
  ('77777777-0000-0000-0000-00000000000a', 'York U12 kits', '11111111-0000-0000-0000-000000000001',
   '33333333-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000003', 'draft'),
  ('77777777-0000-0000-0000-00000000000b', 'Lancaster U13 kits', '11111111-0000-0000-0000-000000000002',
   '33333333-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000004', 'draft');

-- A York catalog item to build lines from.
create temporary table fx as
select i.id as item_id, (select v.id from public.product_variants v where v.product_id = i.product_id limit 1) as variant_id
from public.club_catalog_items i where i.club_id = '11111111-0000-0000-0000-000000000001' limit 1;
grant select on fx to authenticated;

set role authenticated;

-- Coach of club A ---------------------------------------------------------------
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
select from tests.ok((select count(*) from public.clubs) = 1, 'coach A sees only club A');
select from tests.ok((select count(*) from public.teams) = 1, 'coach A sees only own team');
select from tests.ok((select count(*) from public.players where team_id = '33333333-0000-0000-0000-000000000004') = 0,
                'coach A cannot see club B players');
select from tests.ok((select count(*) from public.team_orders) = 1, 'coach A sees only own team orders');
select from tests.no_rows($$update public.team_orders set title = 'x' where id = '77777777-0000-0000-0000-00000000000b'$$,
                     'coach A cannot edit club B order');
select from tests.no_rows($$delete from public.players where team_id = '33333333-0000-0000-0000-000000000004'$$,
                     'coach A cannot delete club B players');
select from tests.denied($$insert into public.team_orders (title, club_id, team_id, created_by)
  values ('hack', '11111111-0000-0000-0000-000000000002', '33333333-0000-0000-0000-000000000004',
          'aaaaaaaa-0000-0000-0000-000000000003')$$, 'coach A cannot create an order for club B');
select from tests.denied($$insert into public.team_order_lines (team_order_id, player_name, catalog_item_id, variant_id, quantity, unit_price)
  select '77777777-0000-0000-0000-00000000000b', 'x', item_id, variant_id, 1, 1 from fx$$,
  'coach A cannot add lines to club B order');

-- Lines on own draft are allowed; after submit they are locked.
insert into public.team_order_lines (team_order_id, player_name, catalog_item_id, variant_id, quantity, unit_price)
select '77777777-0000-0000-0000-00000000000a', 'Liam Carter', item_id, variant_id, 1, 38 from fx;
select from tests.ok((select count(*) from public.team_order_lines) = 1, 'coach A adds a line to own draft');
-- Club A has a club admin: the coach's order goes to club review first, never straight to TGF.
select from tests.denied($$update public.team_orders set status = 'submitted' where id = '77777777-0000-0000-0000-00000000000a'$$,
                    'coach A cannot skip club approval');
update public.team_orders set status = 'club_review' where id = '77777777-0000-0000-0000-00000000000a';
select from tests.ok((select status = 'club_review' from public.team_orders
                 where id = '77777777-0000-0000-0000-00000000000a'), 'coach A sends own order to club review');
select from tests.no_rows($$update public.team_orders set status = 'submitted' where id = '77777777-0000-0000-0000-00000000000a'$$,
                     'coach A cannot approve own order for the club');
select from tests.no_rows($$update public.team_order_lines set quantity = 5$$, 'coach A cannot edit lines after submit');
select from tests.no_rows($$delete from public.team_order_lines$$, 'coach A cannot delete lines after submit');
select from tests.denied($$insert into public.team_order_lines (team_order_id, player_name, catalog_item_id, variant_id, quantity, unit_price)
  select '77777777-0000-0000-0000-00000000000a', 'late', item_id, variant_id, 1, 38 from fx$$,
  'coach A cannot add lines after submit');
select from tests.no_rows($$update public.team_orders set status = 'confirmed' where id = '77777777-0000-0000-0000-00000000000a'$$,
                     'coach A cannot approve own order');
select from tests.denied($$update public.profiles set is_tgf_admin = true where id = auth.uid()$$,
                    'coach A cannot make himself TGF admin');
select from tests.denied($$select public.sync_shopify_product('{}'::jsonb)$$, 'coach A cannot run Shopify sync functions');

-- Club A admin approves the coach's order: it goes to TGF.
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
select from tests.ok(public.order_is_editable('77777777-0000-0000-0000-00000000000a'), 'club A admin can fix an order in club review');
update public.team_orders set status = 'submitted' where id = '77777777-0000-0000-0000-00000000000a';
select from tests.ok((select status = 'submitted' and submitted_at is not null and club_approved_by = 'aaaaaaaa-0000-0000-0000-000000000002'
                        from public.team_orders where id = '77777777-0000-0000-0000-00000000000a'),
                'club A admin approves the order and sends it to TGF');
select from tests.ok((select count(*) = 1 from public.order_status_history
                       where team_order_id = '77777777-0000-0000-0000-00000000000a' and from_status = 'club_review' and to_status = 'submitted'),
                'club approval is logged in the order history');

-- Coach of club B ---------------------------------------------------------------
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', false);
select from tests.ok((select count(*) from public.team_orders where club_id = '11111111-0000-0000-0000-000000000001') = 0,
                'coach B cannot see club A orders');
select from tests.ok((select count(*) from public.team_order_lines) = 0, 'coach B cannot see club A order lines');
select from tests.ok((select count(*) from public.players where team_id = '33333333-0000-0000-0000-000000000002') = 0,
                'coach B cannot see club A players');
select from tests.ok((select count(*) from public.club_catalog_items where club_id = '11111111-0000-0000-0000-000000000001') = 0,
                'coach B cannot see club A prices');
select from tests.ok((select count(*) from public.profiles) = 1, 'coach B sees only own profile');

-- Club A admin ----------------------------------------------------------------------
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
select from tests.ok((select count(*) from public.teams) = 3, 'club A admin sees all club A teams');
select from tests.ok((select count(*) from public.team_orders) = 1, 'club A admin sees club A orders only');
select from tests.ok((select count(*) from public.profiles where id = 'aaaaaaaa-0000-0000-0000-000000000004') = 0,
                'club A admin cannot see club B users');
select from tests.no_rows($$update public.team_orders set title = 'x' where id = '77777777-0000-0000-0000-00000000000b'$$,
                     'club A admin cannot edit club B order');
-- Club admins can also work as coach on any team of their own club (roster + orders).
insert into public.players (id, team_id, first_name, last_name, jersey_number)
values ('99999999-0000-0000-0000-0000000000a1', '33333333-0000-0000-0000-000000000001', 'Admin', 'Added', 21);
select from tests.ok((select count(*) from public.players where id = '99999999-0000-0000-0000-0000000000a1') = 1,
                'club A admin adds a player to a club A team');
insert into public.team_orders (id, title, club_id, team_id, created_by)
values ('77777777-0000-0000-0000-0000000000a1', 'Admin order', '11111111-0000-0000-0000-000000000001',
        '33333333-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002');
insert into public.team_order_lines (team_order_id, player_name, catalog_item_id, variant_id, quantity, unit_price)
select '77777777-0000-0000-0000-0000000000a1', 'Admin Added', item_id, variant_id, 2, 0 from fx;
select from tests.ok((select count(*) from public.team_order_lines where team_order_id = '77777777-0000-0000-0000-0000000000a1') = 1,
                'club A admin creates a draft order with lines for a club A team');
select from tests.denied($$insert into public.players (team_id, first_name, last_name)
  values ('33333333-0000-0000-0000-000000000004', 'x', 'y')$$, 'club A admin cannot add players to club B');
select from tests.denied($$insert into public.team_orders (title, club_id, team_id, created_by)
  values ('hack', '11111111-0000-0000-0000-000000000002', '33333333-0000-0000-0000-000000000004',
          'aaaaaaaa-0000-0000-0000-000000000002')$$, 'club A admin cannot create an order for club B');
delete from public.team_orders where id = '77777777-0000-0000-0000-0000000000a1';
delete from public.players where id = '99999999-0000-0000-0000-0000000000a1';
select from tests.ok((select count(*) from public.team_orders where id = '77777777-0000-0000-0000-0000000000a1') = 0,
                'club A admin deletes own draft');
select from tests.ok((select count(*) from public.individual_orders) = 0, 'club A admin sees no other club parent orders');

-- TGF admin ------------------------------------------------------------------------
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select from tests.ok((select count(*) from public.team_orders) = 2, 'TGF sees every club order');
update public.team_orders set status = 'payment_pending', payment_method = 'invoice'
where id = '77777777-0000-0000-0000-00000000000a';
select from tests.ok((select status = 'payment_pending' from public.team_orders where id = '77777777-0000-0000-0000-00000000000a'),
                'TGF approves an order');

reset role;

-- Service role: Shopify sync functions ------------------------------------------------
set role service_role;
select from tests.ok(public.apply_shopify_order_to_team_order(jsonb_build_object(
  'team_order_id', '77777777-0000-0000-0000-00000000000a', 'shopify_order_id', 'gid://shopify/Order/1',
  'payment_status', 'paid', 'amount_paid', 38, 'updated_at', '2026-11-17T10:00:00Z')) = 'applied',
  'paid webhook confirms the order');
select from tests.ok(public.apply_shopify_order_to_team_order(jsonb_build_object(
  'team_order_id', '77777777-0000-0000-0000-00000000000a', 'shopify_order_id', 'gid://shopify/Order/1',
  'payment_status', 'unpaid', 'updated_at', '2026-11-17T09:00:00Z')) = 'stale_or_missing',
  'older webhook does not overwrite payment status');
select from tests.ok((select status = 'confirmed' and payment_status = 'paid' from public.team_orders
                 where id = '77777777-0000-0000-0000-00000000000a'), 'order stays paid and confirmed');

select from tests.ok(public.sync_shopify_product(jsonb_build_object(
  'shopify_product_id', 555, 'title', 'York Keeper Jersey', 'product_type', 'Jersey', 'image_url', null,
  'tags', jsonb_build_array('club:panna-fc'), 'updated_at', '2026-11-17T10:00:00Z',
  'variants', jsonb_build_array(
     jsonb_build_object('shopify_variant_id', 9001, 'title', 'YM', 'size', 'YM', 'price', 50),
     jsonb_build_object('shopify_variant_id', 9002, 'title', 'YL', 'size', 'YL', 'price', 50)))) = 'synced',
  'product webhook imports a club product');
select from tests.ok(public.sync_shopify_product(jsonb_build_object(
  'shopify_product_id', 555, 'title', 'Old title', 'tags', jsonb_build_array('club:panna-fc'),
  'updated_at', '2026-11-17T08:00:00Z', 'variants', '[]'::jsonb)) = 'stale', 'older product payload is ignored');
select from tests.ok(public.sync_shopify_product(jsonb_build_object(
  'shopify_product_id', 555, 'title', 'York Keeper Jersey', 'tags', jsonb_build_array('club:panna-fc'),
  'updated_at', '2026-11-17T11:00:00Z',
  'variants', jsonb_build_array(jsonb_build_object('shopify_variant_id', 9001, 'size', 'YM', 'price', 50)))) = 'synced',
  'product update removes a variant');
select from tests.ok((select deleted_at is not null from public.product_variants where shopify_variant_id = 9002),
                'removed variant is soft deleted, not erased');
select from tests.ok(public.soft_delete_shopify_product(555, '2026-11-17T12:00:00Z') = 'deleted', 'products/delete soft deletes');
select from tests.ok((select count(*) from public.products where shopify_product_id = 555) = 1, 'deleted product row is kept');
select from tests.ok(public.sync_shopify_product(jsonb_build_object(
  'shopify_product_id', 777, 'title', 'Generic Shorts', 'tags', jsonb_build_array('sale'),
  'updated_at', '2026-11-17T10:00:00Z', 'variants', '[]'::jsonb)) = 'ignored', 'non-club products are not imported');

reset role;
-- Invitations ------------------------------------------------------------------------
insert into public.invitations (id, email, full_name, club_id, team_id, role) values
  ('99999999-0000-0000-0000-000000000001', 'coach@york.test', 'York Coach',
   '11111111-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000002', 'coach'),
  ('99999999-0000-0000-0000-000000000002', 'coach@lanc.test', 'Lancaster Coach',
   '11111111-0000-0000-0000-000000000002', '33333333-0000-0000-0000-000000000004', 'coach');

set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
select from tests.ok((select count(*) from public.invitations) = 0, 'coach cannot read invitations');
select from tests.ok(public.accept_my_invitations() = 1, 'invited coach accepts own invitation');
select from tests.ok(public.accept_my_invitations() = 0, 'accepting twice changes nothing');
select from tests.denied($$insert into public.invitations (email, club_id, role)
  values ('x@y.test', '11111111-0000-0000-0000-000000000001', 'club_admin')$$, 'coach cannot create invitations');

select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
select from tests.ok((select count(*) from public.invitations) = 1, 'club A admin sees only club A invitations');
select from tests.ok((select accepted_at is not null from public.invitations
                      where id = '99999999-0000-0000-0000-000000000001'), 'accepted invitation is marked');
reset role;
select from tests.ok((select accepted_at is null from public.invitations
                      where id = '99999999-0000-0000-0000-000000000002'), 'other invitations stay pending');

-- Phase 3: only TGF creates clubs, seasons and teams and removes access -----------------
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
select from tests.denied($$insert into public.clubs (name, slug) values ('Rogue FC', 'rogue-fc')$$,
                         'club admin cannot create clubs');
select from tests.denied($$insert into public.seasons (club_id, name)
  values ('11111111-0000-0000-0000-000000000001', 'Rogue season')$$, 'club admin cannot create seasons');
select from tests.denied($$insert into public.teams (club_id, name)
  values ('11111111-0000-0000-0000-000000000001', 'Rogue team')$$, 'club admin cannot create teams');
select from tests.no_rows($$update public.clubs set name = 'x' where id = '11111111-0000-0000-0000-000000000001'$$,
                          'club admin cannot edit club details');
select from tests.no_rows($$delete from public.memberships where club_id = '11111111-0000-0000-0000-000000000001'$$,
                          'club admin cannot remove access');

select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
insert into public.clubs (id, name, slug, short_name, color, shopify_tag)
  values ('11111111-0000-0000-0000-0000000000f3', 'Phase Three FC', 'phase-three-fc', 'P3', '#123456', 'club:phase-three-fc');
insert into public.seasons (id, club_id, name, is_current)
  values ('22222222-0000-0000-0000-0000000000f3', '11111111-0000-0000-0000-0000000000f3', '2027', true);
select from tests.denied($$insert into public.seasons (club_id, name, is_current)
  values ('11111111-0000-0000-0000-0000000000f3', '2028', true)$$, 'only one current season per club');
insert into public.teams (club_id, season_id, name, age_group, gender)
  values ('11111111-0000-0000-0000-0000000000f3', '22222222-0000-0000-0000-0000000000f3', 'U9 Coed', 'U9', 'coed');
select from tests.ok((select count(*) from public.teams where club_id = '11111111-0000-0000-0000-0000000000f3') = 1,
                     'TGF creates club, season and team');
reset role;

-- Phase 4: only TGF manages the club catalog and prices ---------------------------------
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
select from tests.denied($$insert into public.products (title) values ('Rogue jersey')$$, 'club admin cannot create products');
select from tests.no_rows($$update public.club_catalog_items set club_price = 1 where club_id = '11111111-0000-0000-0000-000000000001'$$,
                          'club admin cannot change club prices');
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
select from tests.no_rows($$delete from public.club_catalog_variants$$, 'coach cannot remove approved sizes');
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select from tests.ok((select count(*) from public.club_catalog_items where club_id = '11111111-0000-0000-0000-000000000001') > 0,
                     'TGF sees the club catalog');
reset role;

-- Phase 5: roster --------------------------------------------------------------
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
insert into public.players (id, team_id, first_name, last_name, jersey_number, jersey_size)
values ('99999999-0000-0000-0000-0000000000a1', '33333333-0000-0000-0000-000000000002', 'Roster', 'Test', 77, 'YM');
select from tests.ok((select jersey_size = 'YM' from public.players where id = '99999999-0000-0000-0000-0000000000a1'),
                     'coach A adds a player to own team');
update public.players set jersey_size = 'YL' where id = '99999999-0000-0000-0000-0000000000a1';
select from tests.ok((select jersey_size = 'YL' from public.players where id = '99999999-0000-0000-0000-0000000000a1'),
                     'coach A edits own player');
update public.players set active = false where id = '99999999-0000-0000-0000-0000000000a1';
select from tests.ok((select not active from public.players where id = '99999999-0000-0000-0000-0000000000a1'),
                     'coach A removes (deactivates) own player');
select from tests.denied($$insert into public.players (team_id, first_name, last_name)
  values ('33333333-0000-0000-0000-000000000004', 'hack', 'x')$$, 'coach A cannot add players to club B team');
select from tests.denied($$update public.players set team_id = '33333333-0000-0000-0000-000000000004'
  where id = '99999999-0000-0000-0000-0000000000a1'$$, 'coach A cannot move a player to club B');
select from tests.no_rows($$update public.players set first_name = 'x' where id = '99999999-0000-0000-0000-000000000004'$$,
                     'coach A cannot edit club B players');

select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', false);
select from tests.ok((select count(*) from public.players where id = '99999999-0000-0000-0000-0000000000a1') = 0,
                     'coach B cannot see club A roster');
reset role;

-- Phase 6: order form (prices and totals set by the database) -------------------
create temporary table fx6 as
select
  (select id from public.club_catalog_items where product_id = '44444444-0000-0000-0000-000000000001') as home_item,
  (select v.id from public.product_variants v where v.product_id = '44444444-0000-0000-0000-000000000001' and v.size = 'YM') as home_ym,
  (select id from public.club_catalog_items where product_id = '44444444-0000-0000-0000-000000000004') as shorts_item,
  (select v.id from public.product_variants v where v.product_id = '44444444-0000-0000-0000-000000000004' and v.size = 'YM') as shorts_ym;
grant select on fx6 to authenticated;
update public.clubs set personalization_fee = 5 where id = '11111111-0000-0000-0000-000000000001';

set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
insert into public.team_orders (id, title, club_id, team_id, created_by, total)
values ('77777777-0000-0000-0000-0000000000c6', 'Phase 6 kits', '11111111-0000-0000-0000-000000000001',
        '33333333-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000003', 999);
select from tests.ok((select total = 0 from public.team_orders where id = '77777777-0000-0000-0000-0000000000c6'),
                     'a new order always starts at total 0');

insert into public.team_order_lines (team_order_id, player_name, catalog_item_id, variant_id, jersey_number, name_on_back, quantity, unit_price)
select '77777777-0000-0000-0000-0000000000c6', 'Test Player', home_item, home_ym, 7, ' carter ', 1, 0.01 from fx6;
select from tests.ok((select unit_price = 38 and personalization_fee = 5 and name_on_back = 'CARTER'
                        from public.team_order_lines where team_order_id = '77777777-0000-0000-0000-0000000000c6'),
                     'the database sets the club price and personalization fee, ignoring the client price');

insert into public.team_order_lines (team_order_id, player_name, catalog_item_id, variant_id, jersey_number, name_on_back, quantity, unit_price)
select '77777777-0000-0000-0000-0000000000c6', 'Test Player', shorts_item, shorts_ym, 7, 'CARTER', 1, 0 from fx6;
select from tests.ok((select jersey_number is null and name_on_back is null and personalization_fee = 0 and unit_price = 20
                        from public.team_order_lines l, fx6
                       where l.team_order_id = '77777777-0000-0000-0000-0000000000c6' and l.catalog_item_id = fx6.shorts_item),
                     'shorts (not personalizable) never carry a name, number or fee');
select from tests.ok((select total = 63 from public.team_orders where id = '77777777-0000-0000-0000-0000000000c6'),
                     'order total is recalculated from the lines (38 + 5 + 20)');

select from tests.denied($$update public.team_orders set total = 1 where id = '77777777-0000-0000-0000-0000000000c6'$$,
                         'coach A cannot set the order total by hand');
select from tests.denied($$insert into public.team_order_lines (team_order_id, player_name, catalog_item_id, variant_id, quantity, unit_price)
  select '77777777-0000-0000-0000-0000000000c6', 'x', home_item, shorts_ym, 1, 0 from fx6$$,
  'coach A cannot use a size that is not approved for the product');

delete from public.team_order_lines l using fx6
 where l.team_order_id = '77777777-0000-0000-0000-0000000000c6' and l.catalog_item_id = fx6.shorts_item;
select from tests.ok((select total = 43 from public.team_orders where id = '77777777-0000-0000-0000-0000000000c6'),
                     'removing a line updates the total');
reset role;

select from tests.denied($$update public.club_catalog_items set version = 'fan', personalizable = true
  where product_id = '44444444-0000-0000-0000-000000000002'$$, 'a fan version cannot be personalized');

-- Phase 7: TGF review ------------------------------------------------------------
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
update public.team_orders set status = 'changes_requested', tgf_comment = 'Please check #7'
 where id = '77777777-0000-0000-0000-00000000000a';
select from tests.ok((select count(*) from public.order_status_history
                       where team_order_id = '77777777-0000-0000-0000-00000000000a'
                         and to_status = 'changes_requested' and comment = 'Please check #7') = 1,
                     'TGF request for changes is logged with its comment');

select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
update public.team_order_lines set quantity = 2 where team_order_id = '77777777-0000-0000-0000-00000000000a';
select from tests.ok((select bool_and(quantity = 2) from public.team_order_lines
                       where team_order_id = '77777777-0000-0000-0000-00000000000a'),
                     'coach A can fix lines when TGF asks for changes');
select from tests.denied($$update public.team_orders set tgf_comment = 'x' where id = '77777777-0000-0000-0000-00000000000a'$$,
                         'coach A cannot edit the TGF comment');
-- The fixed order goes back through the club admin before reaching TGF again.
update public.team_orders set status = 'club_review' where id = '77777777-0000-0000-0000-00000000000a';
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
update public.team_orders set status = 'submitted' where id = '77777777-0000-0000-0000-00000000000a';

select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
update public.team_orders set status = 'confirmed', approved_at = now(), approved_by = auth.uid()
 where id = '77777777-0000-0000-0000-00000000000a';
select from tests.ok((select status = 'confirmed' from public.team_orders where id = '77777777-0000-0000-0000-00000000000a'),
                     'TGF approves a resubmitted order');

select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
select from tests.no_rows($$update public.team_order_lines set quantity = 3 where team_order_id = '77777777-0000-0000-0000-00000000000a'$$,
                          'coach A cannot edit an approved order');
reset role;

-- Club logos (Storage) -----------------------------------------------------------
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
select from tests.denied($$insert into storage.objects (bucket_id, name) values ('club-logos', 'x/logo.png')$$,
                         'club admin cannot upload club logos');
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
insert into storage.objects (bucket_id, name) values ('club-logos', '11111111-0000-0000-0000-000000000001/logo.png');
select from tests.ok((select count(*) from storage.objects where bucket_id = 'club-logos') = 1, 'TGF uploads a club logo');
reset role;

-- Pilot features: quick orders, production tracking, product images --------------
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
insert into public.team_orders (id, title, club_id, team_id, created_by, order_type)
values ('77777777-0000-0000-0000-0000000000d1', 'Extra sets', '11111111-0000-0000-0000-000000000001',
        '33333333-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000003', 'quick');
insert into public.team_order_lines (team_order_id, player_name, catalog_item_id, variant_id, quantity, unit_price)
select '77777777-0000-0000-0000-0000000000d1', 'Team order', home_item, home_ym, 5, 0 from fx6;
select from tests.ok((select total = 190 from public.team_orders where id = '77777777-0000-0000-0000-0000000000d1'),
                     'quick order: 5 home jerseys at club price, no name so no fee (5 x 38)');
select from tests.denied($$update public.team_orders set production_stage = 'sewing' where id = '77777777-0000-0000-0000-0000000000d1'$$,
                         'coach A cannot set the production stage');
select from tests.denied($$update public.team_orders set estimated_delivery_date = '2027-01-01' where id = '77777777-0000-0000-0000-0000000000d1'$$,
                         'coach A cannot set the estimated delivery date');
select from tests.denied($$update public.team_orders set order_type = 'roster' where id = '77777777-0000-0000-0000-0000000000d1'$$,
                         'coach A cannot change the order type');
select from tests.denied($$insert into storage.objects (bucket_id, name) values ('product-images', 'x/image.png')$$,
                         'coach A cannot upload product images');

select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
update public.team_orders set production_stage = 'sewing', estimated_delivery_date = '2027-01-20'
 where id = '77777777-0000-0000-0000-00000000000a';
select from tests.ok((select production_stage = 'sewing' and production_stage_at is not null
                        from public.team_orders where id = '77777777-0000-0000-0000-00000000000a'),
                     'TGF confirms a production stage and its date is recorded');
insert into storage.objects (bucket_id, name) values ('product-images', '44444444-0000-0000-0000-000000000001/image.png');
select from tests.ok((select count(*) from storage.objects where bucket_id = 'product-images') = 1, 'TGF uploads a product image');
reset role;

-- Cashback: only TGF sets a club's rate; members can read it -------------------------
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
select from tests.ok((select cashback_percent = 0 from public.clubs where id = '11111111-0000-0000-0000-000000000001'),
                     'club A admin reads its own cashback rate');
select from tests.no_rows($$update public.clubs set cashback_percent = 40 where id = '11111111-0000-0000-0000-000000000001'$$,
                          'club A admin cannot change its cashback rate');
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
select from tests.no_rows($$update public.clubs set cashback_percent = 40 where id = '11111111-0000-0000-0000-000000000001'$$,
                          'coach A cannot change the cashback rate');
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
update public.clubs set cashback_percent = 5 where id = '11111111-0000-0000-0000-000000000001';
select from tests.ok((select cashback_percent = 5 from public.clubs where id = '11111111-0000-0000-0000-000000000001'),
                     'TGF sets a club cashback rate');
select from tests.denied($$update public.clubs set cashback_percent = 80 where id = '11111111-0000-0000-0000-000000000001'$$,
                         'cashback rate is capped at 50%');
reset role;

-- Payments: clubs can never mark an order paid or confirmed themselves -----------------
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
select from tests.denied($$update public.team_orders set paid_at = now(), payment_status = 'paid' where id = '77777777-0000-0000-0000-0000000000d1'$$,
                         'coach A cannot mark its own order as paid');
select from tests.denied($$update public.team_orders set invoice_url = 'https://example.com' where id = '77777777-0000-0000-0000-0000000000d1'$$,
                         'coach A cannot change the payment link');
reset role;

-- TGF approves with a payment link (same values the portal writes) ---------------------
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
update public.team_orders
   set status = 'submitted' where id = '77777777-0000-0000-0000-0000000000d1' and status = 'draft';
update public.team_orders
   set status = 'payment_pending', approved_at = now(), invoice_url = '/pay/77777777-0000-0000-0000-0000000000d1',
       invoice_sent_at = now(), payment_status = 'unpaid', payment_method = 'invoice'
 where id = '77777777-0000-0000-0000-0000000000d1';
select from tests.ok((select status = 'payment_pending' and invoice_url is not null from public.team_orders
                       where id = '77777777-0000-0000-0000-0000000000d1'),
                     'TGF approves an order and attaches its payment link');
update public.team_orders
   set status = 'confirmed', payment_status = 'paid', paid_at = now(), amount_paid = total
 where id = '77777777-0000-0000-0000-0000000000d1';
select from tests.ok((select status = 'confirmed' and payment_status = 'paid' from public.team_orders
                       where id = '77777777-0000-0000-0000-0000000000d1'),
                     'paying the link confirms the order');
reset role;

-- Deactivated products stay visible on the orders that hold them --------------------------
select from tests.ok(true, 'setup');
update public.club_catalog_items set active = false
 where id = (select catalog_item_id from public.team_order_lines where team_order_id = '77777777-0000-0000-0000-0000000000d1' limit 1);
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
select from tests.ok((select count(*) from public.club_catalog_items i
                       where not i.active
                         and exists (select 1 from public.team_order_lines l where l.catalog_item_id = i.id and l.team_order_id = '77777777-0000-0000-0000-0000000000d1')) = 1,
                     'coach A still sees a deactivated product that is on its order');
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', false);
select from tests.ok((select count(*) from public.club_catalog_items where not active) = 0,
                     'coach B does not see deactivated products of another club');
reset role;

-- Store sales by club: a club admin reads only its own club's share; nobody else writes ------
insert into public.individual_orders (shopify_order_id, club_id, order_name, total, financial_status, created_at)
values ('gid://shopify/Order/9001', '11111111-0000-0000-0000-000000000001', '#9001', 120, 'paid', now());
insert into public.individual_order_clubs (shopify_order_id, club_id, amount, items, financial_status, ordered_at) values
  ('gid://shopify/Order/9001', '11111111-0000-0000-0000-000000000001', 80, 2, 'paid', now()),
  ('gid://shopify/Order/9001', '11111111-0000-0000-0000-000000000002', 25, 1, 'paid', now());
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
select from tests.ok((select coalesce(sum(amount), 0) = 80 from public.individual_order_clubs),
                     'club admin sees only its own club share of a mixed store order');
select from tests.denied($$insert into public.individual_order_clubs (shopify_order_id, club_id, amount)
                          values ('gid://shopify/Order/9001', '11111111-0000-0000-0000-000000000001', 999)$$,
                         'club admin cannot write store sales');
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000003', false);
select from tests.ok((select count(*) = 0 from public.individual_order_clubs), 'coaches do not see store sales');
reset role;

-- Only TGF sets the transaction fee --------------------------------------------------------
insert into public.team_orders (id, title, club_id, team_id, created_by, status) values
  ('77777777-0000-0000-0000-0000000000fe', 'York fee test', '11111111-0000-0000-0000-000000000001',
   '33333333-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000002', 'draft');
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
select from tests.denied($$update public.team_orders set transaction_fee = 0 where id = '77777777-0000-0000-0000-0000000000fe'$$,
                         'club admin cannot change the transaction fee');
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
update public.team_orders set transaction_fee = 4.2 where id = '77777777-0000-0000-0000-0000000000fe';
select from tests.ok((select transaction_fee = 4.2 from public.team_orders where id = '77777777-0000-0000-0000-0000000000fe'),
                     'TGF sets the transaction fee');
reset role;

-- Store purchases by player: each role reads only its own club / team; only TGF writes -------
insert into public.store_sale_players (shopify_order_id, line_id, club_id, team_id, player_id, product_title, state, matched_by) values
  ('gid://shopify/Order/9001', 'l1', '11111111-0000-0000-0000-000000000002', '33333333-0000-0000-0000-000000000004',
   '99999999-0000-0000-0000-000000000004', 'Bundle', 'matched', 'auto'),
  ('gid://shopify/Order/9001', 'l2', '11111111-0000-0000-0000-000000000001', '33333333-0000-0000-0000-000000000002',
   null, 'Bundle', 'review', null);
set role authenticated;
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000004', false);
select from tests.ok((select count(*) = 1 and bool_and(line_id = 'l1') from public.store_sale_players), 'coach sees only their team store purchases');
select from tests.no_rows($$update public.store_sale_players set state = 'dismissed' where line_id = 'l1'$$, 'coach cannot change store purchases');
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000002', false);
select from tests.ok((select count(*) = 1 and bool_and(line_id = 'l2') from public.store_sale_players), 'club admin sees only their club store purchases');
select from tests.no_rows($$update public.store_sale_players set state = 'dismissed' where line_id = 'l2'$$, 'club admin cannot link store purchases');
select from set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', false);
select from tests.ok((select count(*) = 2 from public.store_sale_players), 'TGF sees every store purchase');
reset role;

\echo 'All RLS tests passed'
