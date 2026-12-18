-- Sample data for local and staging only. Club names are real TGF clubs; players and prices are
-- invented (never load real players: they are minors).
-- Never run on production.
-- Users are created through Supabase Auth; see README "Primeros usuarios".

insert into public.clubs (id, name, slug, short_name, color, shopify_tag, contact_email) values
  ('11111111-0000-0000-0000-000000000001', 'Panna FC', 'panna-fc', 'PFC', '#B3202A', 'club:panna-fc', null),
  ('11111111-0000-0000-0000-000000000002', 'Santa Cruz FC', 'santa-cruz-fc', 'SCF', '#1D6B4A', 'club:santa-cruz-fc', null);

insert into public.seasons (id, club_id, name, starts_on, ends_on, is_current) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', '2027', '2027-01-01', '2027-12-31', true),
  ('22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000002', '2027', '2027-01-01', '2027-12-31', true);

insert into public.teams (id, club_id, season_id, name, age_group, gender) values
  ('33333333-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 'U10 Girls', 'U10', 'girls'),
  ('33333333-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 'U12 Boys',  'U12', 'boys'),
  ('33333333-0000-0000-0000-000000000003', '11111111-0000-0000-0000-000000000001', '22222222-0000-0000-0000-000000000001', 'U14 Boys',  'U14', 'boys'),
  ('33333333-0000-0000-0000-000000000004', '11111111-0000-0000-0000-000000000002', '22222222-0000-0000-0000-000000000002', 'U13 Girls', 'U13', 'girls');

insert into public.players (team_id, first_name, last_name, jersey_number, jersey_size, shorts_size, socks_size)
select '33333333-0000-0000-0000-000000000002', split_part(n, ' ', 1), split_part(n, ' ', 2), num, j, s, k
from (values
  ('Liam Carter', 1, 'YL', 'YL', 'YL'),     ('Noah Bennett', 2, 'YM', 'YM', 'YM'),
  ('Mason Reyes', 3, 'YL', 'YL', 'YL'),     ('Ethan Brooks', 4, 'AS', 'AS', 'AS'),
  ('Lucas Romero', 5, 'YL', 'YM', 'YL'),    ('Owen Mitchell', 6, 'YM', 'YM', 'YM'),
  ('Caleb Foster', 7, 'YL', 'YL', 'YL'),    ('Jackson Hayes', 8, 'AS', 'YL', 'AS'),
  ('Aiden Kim', 9, 'YM', 'YM', 'YM'),       ('Mateo Silva', 10, 'YL', 'YL', 'YL'),
  ('Elijah Grant', 11, 'YL', 'YL', 'YL'),   ('Logan Price', 12, 'AS', 'AS', 'AS'),
  ('Daniel Ortiz', 13, 'YM', 'YS', 'YM'),   ('Henry Walsh', 14, 'YL', 'YL', 'YL'),
  ('Sebastian Cruz', 15, 'YM', 'YM', 'YM'), ('Wyatt Nguyen', 16, 'AS', 'AS', 'AS'),
  ('Julian Perez', 17, 'YL', 'YL', 'YL'),   ('Ryan Doyle', 18, 'YM', 'YM', 'YM')
) as v(n, num, j, s, k);

-- Products (normally synced from Shopify; shopify ids left null in sample data)
insert into public.products (id, title, product_type, tags) values
  ('44444444-0000-0000-0000-000000000001', 'Panna FC Home Jersey', 'Jersey', '{club:panna-fc}'),
  ('44444444-0000-0000-0000-000000000002', 'Panna FC Away Jersey', 'Jersey', '{club:panna-fc}'),
  ('44444444-0000-0000-0000-000000000003', 'Panna FC Training Kit', 'Training', '{club:panna-fc}'),
  ('44444444-0000-0000-0000-000000000004', 'Panna FC Shorts', 'Shorts', '{club:panna-fc}'),
  ('44444444-0000-0000-0000-000000000005', 'Panna FC Soccer Socks', 'Socks', '{club:panna-fc}'),
  ('44444444-0000-0000-0000-000000000006', 'Panna FC Tracksuit', 'Warm-up', '{club:panna-fc}'),
  ('44444444-0000-0000-0000-000000000007', 'Panna FC Backpack', 'Accessory', '{club:panna-fc}');

insert into public.product_variants (product_id, size, base_price)
select p.id, s.size, p_price.price
from public.products p
join (values
  ('44444444-0000-0000-0000-000000000001'::uuid, 45.00), ('44444444-0000-0000-0000-000000000002'::uuid, 45.00),
  ('44444444-0000-0000-0000-000000000003'::uuid, 58.00), ('44444444-0000-0000-0000-000000000004'::uuid, 25.00),
  ('44444444-0000-0000-0000-000000000006'::uuid, 85.00)
) as p_price(pid, price) on p_price.pid = p.id
cross join (values ('YS'), ('YM'), ('YL'), ('AS'), ('AM'), ('AL'), ('AXL')) as s(size);

-- Socks and the backpack come in one size.
insert into public.product_variants (product_id, size, base_price)
values ('44444444-0000-0000-0000-000000000005', 'One size', 14.00),
       ('44444444-0000-0000-0000-000000000007', 'One size', 40.00);

-- Panna FC private catalog with club prices
insert into public.club_catalog_items (club_id, product_id, club_price, uniform_type) values
  ('11111111-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000001', 38.00, 'home'),
  ('11111111-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000002', 38.00, 'away'),
  ('11111111-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000003', 48.00, 'training'),
  ('11111111-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000004', 20.00, null),
  ('11111111-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000005', 10.00, null),
  ('11111111-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000006', 72.00, null),
  ('11111111-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000007', 32.00, null);

-- Jerseys are the player version (name and number); shorts, socks and the rest carry no personalization.
update public.club_catalog_items set version = 'player'
 where product_id in ('44444444-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000002');
update public.club_catalog_items set personalizable = false
 where product_id not in ('44444444-0000-0000-0000-000000000001', '44444444-0000-0000-0000-000000000002');

-- Approve every size of each catalog item (TGF can switch sizes off later)
insert into public.club_catalog_variants (catalog_item_id, variant_id)
select i.id, v.id
from public.club_catalog_items i
join public.product_variants v on v.product_id = i.product_id;
