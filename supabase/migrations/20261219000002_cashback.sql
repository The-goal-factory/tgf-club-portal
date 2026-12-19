-- Season cashback program: each club earns a percentage of what it buys from TGF in a season.
-- Only TGF admins can change the rate (the existing "tgf admins manage clubs" policy is the only
-- UPDATE policy on clubs). Members can read their own club's rate.
alter table public.clubs
  add column if not exists cashback_percent numeric(5,2) not null default 0
  check (cashback_percent >= 0 and cashback_percent <= 50);

comment on column public.clubs.cashback_percent is
  'Season cashback rate (%) applied to paid/approved team orders of the current season.';
