-- leaderboard/lock_cloud_saves.sql
--
-- Run this in the Supabase SQL editor, once the game version that ships with it
-- is live. Safe to run again.
--
-- Closes `players` to the public key. A recovery-code player goes through the
-- functions below, which check the code. A Google player is also allowed to
-- reach their own row, and nothing else.

begin;

alter table players enable row level security;

-- Start from nothing: drop every existing policy, whatever it is called
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'players' loop
    execute format('drop policy %I on public.players', p.policyname);
  end loop;
end $$;

revoke all on table players from public, anon, authenticated;
grant select, insert on table players to authenticated;
grant update (save_data) on table players to authenticated;

create policy "own row: read" on players for select
  to authenticated using (auth_user_id = auth.uid());
create policy "own row: create" on players for insert
  to authenticated with check (auth_user_id = auth.uid());
create policy "own row: save" on players for update
  to authenticated using (auth_user_id = auth.uid()) with check (auth_user_id = auth.uid());

-- ── What the game may ask for ────────────────────────────────────────────────

create or replace function cloud_username_available(p_username text) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from players where username = p_username)
$$;

-- Sign In: name and recovery code together, or nothing
create or replace function cloud_login(p_username text, p_recovery_code text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('client_id', client_id, 'save_data', save_data, 'auth_user_id', auth_user_id)
  from players
  where username = p_username and recovery_code = p_recovery_code and p_recovery_code <> ''
  limit 1
$$;

create or replace function cloud_load(p_client_id players.client_id%type, p_recovery_code text default null)
returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('username', username, 'save_data', save_data,
                           'updated_at', updated_at, 'auth_user_id', auth_user_id)
  from players
  where client_id = p_client_id
    and (recovery_code = p_recovery_code or auth_user_id = auth.uid())
$$;

create or replace function cloud_save(
  p_client_id players.client_id%type, p_save players.save_data%type, p_recovery_code text default null
) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update players set save_data = p_save
    where client_id = p_client_id
      and (recovery_code = p_recovery_code or auth_user_id = auth.uid());
  return found;
end $$;

-- Accounts made before recovery codes existed have none. The first time such a
-- device comes back it sets one. A row that already has a code, or is linked to
-- Google, can never be claimed.
create or replace function cloud_claim(p_client_id players.client_id%type, p_new_code text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_new_code is null or p_new_code !~ '^[A-Z0-9]{8}$' then return false; end if;
  update players set recovery_code = p_new_code
    where client_id = p_client_id and recovery_code is null and auth_user_id is null;
  return found;
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('cloud_username_available', 'cloud_login', 'cloud_load', 'cloud_save', 'cloud_claim')
  loop
    execute format('revoke all on function %s from public', f.sig);
    execute format('grant execute on function %s to anon, authenticated', f.sig);
  end loop;
end $$;

commit;

-- Make the API notice the new functions straight away
notify pgrst, 'reload schema';

-- To check it worked, run this. anon should not appear at all.
--   select grantee, privilege_type from information_schema.role_table_grants
--   where table_name = 'players' and grantee in ('anon', 'authenticated');
