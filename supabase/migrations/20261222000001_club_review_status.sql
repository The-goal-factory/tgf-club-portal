-- New order status: the club admin approves a coach's order before it reaches The Goal Factory.
-- (Own migration: a new enum value cannot be used in the transaction that adds it.)
alter type public.order_status add value if not exists 'club_review' after 'draft';
