-- supabase/shop.sql
--
-- Fish INK Shop: Pearls, purchases and what players own.
-- Run in the Supabase SQL editor. Safe to run again.
--
-- The rule: a player can read their own rows and nothing else. Only the three
-- functions below ever write, and two of them only answer to the server.

-- ── Tables ───────────────────────────────────────────────────────────────────

create table if not exists shop_catalog (
  sku          text primary key,
  kind         text not null check (kind in ('pack', 'item')),
  name         text not null,
  price_cents  integer,   -- packs: real money, US cents
  pearls       integer,   -- packs: Pearls you get
  price_pearls integer,   -- items: price in Pearls
  grants       text[],    -- items: what you get
  active       boolean not null default true,
  check (
    (kind = 'pack' and coalesce(price_cents, 0) > 0 and coalesce(pearls, 0) > 0) or
    (kind = 'item' and coalesce(price_pearls, 0) > 0 and coalesce(cardinality(grants), 0) > 0)
  )
);

create table if not exists shop_wallets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pearls  integer not null default 0   -- can go below zero after a refund
);

create table if not exists shop_entitlements (
  user_id    uuid not null references auth.users (id) on delete cascade,
  item_id    text not null,
  source     text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

-- Money records stay even if the account is deleted, so no foreign key
create table if not exists shop_purchases (
  id             bigint generated always as identity primary key,
  user_id        uuid not null,
  sku            text not null,
  amount_cents   integer not null,
  currency       text not null,
  session_id     text not null unique,   -- one Stripe checkout pays out once
  payment_intent text,
  pearls         integer not null,
  status         text not null default 'paid' check (status in ('paid', 'refunded')),
  created_at     timestamptz not null default now()
);

create table if not exists shop_ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  delta      integer not null,
  reason     text not null,
  ref        text,
  created_at timestamptz not null default now()
);

-- ── Who can do what ──────────────────────────────────────────────────────────

alter table shop_catalog      enable row level security;
alter table shop_wallets      enable row level security;
alter table shop_entitlements enable row level security;
alter table shop_purchases    enable row level security;
alter table shop_ledger       enable row level security;

revoke insert, update, delete, truncate
  on shop_catalog, shop_wallets, shop_entitlements, shop_purchases, shop_ledger
  from anon, authenticated;

drop policy if exists "anyone reads the catalog" on shop_catalog;
create policy "anyone reads the catalog" on shop_catalog for select using (active);

drop policy if exists "own wallet" on shop_wallets;
create policy "own wallet" on shop_wallets for select to authenticated using (user_id = auth.uid());

drop policy if exists "own items" on shop_entitlements;
create policy "own items" on shop_entitlements for select to authenticated using (user_id = auth.uid());

drop policy if exists "own purchases" on shop_purchases;
create policy "own purchases" on shop_purchases for select to authenticated using (user_id = auth.uid());

drop policy if exists "own ledger" on shop_ledger;
create policy "own ledger" on shop_ledger for select to authenticated using (user_id = auth.uid());

-- ── Spending Pearls (the signed-in player) ───────────────────────────────────

create or replace function shop_buy(p_sku text) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_user    uuid := auth.uid();
  v_item    shop_catalog;
  v_balance integer;
begin
  if v_user is null then raise exception 'sign_in_first'; end if;

  select * into v_item from shop_catalog where sku = p_sku and kind = 'item' and active;
  if not found then raise exception 'not_for_sale'; end if;

  insert into shop_wallets (user_id) values (v_user) on conflict do nothing;
  -- Locks this wallet, so two clicks at once cannot spend the same Pearls
  select pearls into v_balance from shop_wallets where user_id = v_user for update;

  if not exists (
    select 1 from unnest(v_item.grants) g
    where not exists (select 1 from shop_entitlements e where e.user_id = v_user and e.item_id = g)
  ) then raise exception 'already_owned'; end if;

  if v_balance < v_item.price_pearls then raise exception 'not_enough_pearls'; end if;

  update shop_wallets set pearls = pearls - v_item.price_pearls where user_id = v_user;
  insert into shop_ledger (user_id, delta, reason, ref) values (v_user, -v_item.price_pearls, 'buy', p_sku);
  insert into shop_entitlements (user_id, item_id, source)
    select v_user, g, p_sku from unnest(v_item.grants) g
    on conflict do nothing;

  return v_balance - v_item.price_pearls;
end $$;

-- ── Paying out a purchase (the Stripe webhook only) ──────────────────────────

create or replace function shop_grant_pack(
  p_user uuid, p_sku text, p_session text, p_intent text, p_amount integer, p_currency text
) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_pack   shop_catalog;
  v_pearls integer;
begin
  select * into v_pack from shop_catalog where sku = p_sku and kind = 'pack';
  if not found then raise exception 'unknown_pack'; end if;

  insert into shop_wallets (user_id) values (p_user) on conflict do nothing;
  perform 1 from shop_wallets where user_id = p_user for update;

  -- Stripe can send the same event more than once
  if exists (select 1 from shop_purchases where session_id = p_session) then return 0; end if;

  -- The first pack a player ever buys is doubled
  v_pearls := v_pack.pearls;
  if not exists (select 1 from shop_purchases where user_id = p_user) then
    v_pearls := v_pearls * 2;
  end if;

  insert into shop_purchases (user_id, sku, amount_cents, currency, session_id, payment_intent, pearls)
    values (p_user, p_sku, p_amount, p_currency, p_session, p_intent, v_pearls);
  update shop_wallets set pearls = pearls + v_pearls where user_id = p_user;
  insert into shop_ledger (user_id, delta, reason, ref) values (p_user, v_pearls, 'purchase', p_session);
  return v_pearls;
end $$;

-- Takes the Pearls back after a refund or a chargeback
create or replace function shop_reverse_purchase(p_intent text) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_buy shop_purchases;
begin
  select * into v_buy from shop_purchases
    where payment_intent = p_intent and status = 'paid' for update;
  if not found then return 0; end if;

  update shop_purchases set status = 'refunded' where id = v_buy.id;
  update shop_wallets set pearls = pearls - v_buy.pearls where user_id = v_buy.user_id;
  insert into shop_ledger (user_id, delta, reason, ref) values (v_buy.user_id, -v_buy.pearls, 'refund', p_intent);
  return v_buy.pearls;
end $$;

-- Postgres lets anyone run a new function unless told otherwise
revoke all on function shop_buy(text) from public, anon;
grant execute on function shop_buy(text) to authenticated;
revoke all on function shop_grant_pack(uuid, text, text, text, integer, text) from public, anon, authenticated;
grant execute on function shop_grant_pack(uuid, text, text, text, integer, text) to service_role;
revoke all on function shop_reverse_purchase(text) from public, anon, authenticated;
grant execute on function shop_reverse_purchase(text) to service_role;

-- ── What is for sale (keep js/store.js the same) ─────────────────────────────

insert into shop_catalog (sku, kind, name, price_cents, pearls) values
  ('pearls_100',   'pack', 'Handful of Pearls',  99,    100),
  ('pearls_550',   'pack', 'Pouch of Pearls',    499,   550),
  ('pearls_1200',  'pack', 'Chest of Pearls',    999,   1200),
  ('pearls_2600',  'pack', 'Treasure of Pearls', 1999,  2600),
  ('pearls_7000',  'pack', 'Hoard of Pearls',    4999,  7000),
  ('pearls_15000', 'pack', 'Kraken''s Vault',    9999,  15000)
on conflict (sku) do update
  set name = excluded.name, price_cents = excluded.price_cents, pearls = excluded.pearls;

insert into shop_catalog (sku, kind, name, price_pearls, grants) values
  ('drone_red',     'item', 'Red drone',         150, '{drone_red}'),
  ('drone_night',   'item', 'Night drone',       150, '{drone_night}'),
  ('drone_guard',   'item', 'Night Guard drone', 150, '{drone_guard}'),
  ('drone_cage',    'item', 'Night Cage drone',  150, '{drone_cage}'),
  ('drone_all',     'item', 'All drone skins',   500, '{drone_red,drone_night,drone_guard,drone_cage}'),
  ('bobber_blue',   'item', 'Blue float',        50,  '{bobber_blue}'),
  ('bobber_teal',   'item', 'Teal float',        50,  '{bobber_teal}'),
  ('bobber_green',  'item', 'Green float',       50,  '{bobber_green}'),
  ('bobber_purple', 'item', 'Purple float',      50,  '{bobber_purple}'),
  ('bobber_pink',   'item', 'Pink float',        50,  '{bobber_pink}'),
  ('bobber_gold',   'item', 'Gold float',        50,  '{bobber_gold}'),
  ('bobber_black',  'item', 'Black float',       50,  '{bobber_black}'),
  ('bobber_white',  'item', 'White float',       50,  '{bobber_white}'),
  ('bobber_all',    'item', 'All float colours', 250,
     '{bobber_blue,bobber_teal,bobber_green,bobber_purple,bobber_pink,bobber_gold,bobber_black,bobber_white}')
on conflict (sku) do update
  set name = excluded.name, price_pearls = excluded.price_pearls, grants = excluded.grants;
