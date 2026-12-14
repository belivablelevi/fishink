-- leaderboard/auto_delete_names.sql
-- Run this once in your Supabase project's SQL editor, after schema.sql.
--
-- Keeps chosen names off the leaderboard for good (it starts with names that
-- contain "testing" or "qa", see the bottom of this file). Names you list in the
-- blocked_names table are deleted from leaderboard_scores right away, and any
-- later attempt to submit a score under one of them is thrown away (and any
-- row that player still has is deleted), so the name can't come back.
--
-- The names live only in your database, never in the game's code. The table has
-- row level security on and no policies, so the public anon key can neither read
-- nor change it. Only you can, from the SQL editor or the table view.

create table if not exists blocked_names (
  -- Lower case letters and digits only. Names are compared after dropping case,
  -- spaces and symbols, so "Bad_Name", "bad name" and "B4d.Name" can all be
  -- caught by one entry ("badname" or "b4dname").
  name_key text primary key check (name_key ~ '^[a-z0-9]+$'),
  -- exact:    the whole name must match.
  -- contains: any name that has it anywhere inside matches.
  -- word:     matches only when it stands alone as a word, split on spaces,
  --           digits, underscores and symbols ("QA_tester" and "qa 2" match,
  --           "Qasim" and "Aqaba" do not).
  mode text not null default 'exact' check (mode in ('exact', 'contains', 'word')),
  added_at timestamptz not null default now()
);

alter table blocked_names enable row level security;

create or replace function name_key_of(n text) returns text
language sql immutable as $$
  select regexp_replace(lower(coalesce(n, '')), '[^a-z0-9]', '', 'g')
$$;

create or replace function name_is_blocked(n text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from blocked_names b
    where (b.mode = 'exact'    and name_key_of(n) = b.name_key)
       or (b.mode = 'contains' and position(b.name_key in name_key_of(n)) > 0)
       or (b.mode = 'word'     and lower(coalesce(n, '')) ~ ('(^|[^a-z])' || b.name_key || '([^a-z]|$)'))
  )
$$;

-- Before every insert or update on the leaderboard: drop the write if the name
-- is blocked, and delete whatever row that player had.
create or replace function leaderboard_block_names() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if name_is_blocked(new.name) then
    delete from leaderboard_scores where client_id = new.client_id;
    return null;
  end if;
  return new;
end
$$;

drop trigger if exists leaderboard_block_names on leaderboard_scores;
create trigger leaderboard_block_names
  before insert or update on leaderboard_scores
  for each row execute function leaderboard_block_names();

-- Whenever you add or change a blocked name, clear out the rows already there.
create or replace function blocked_names_sweep() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from leaderboard_scores where name_is_blocked(name);
  return null;
end
$$;

drop trigger if exists blocked_names_sweep on blocked_names;
create trigger blocked_names_sweep
  after insert or update on blocked_names
  for each statement execute function blocked_names_sweep();

-- Nobody but you needs to call these directly (so nobody can use them to probe
-- the list through the public API).
revoke all on function name_is_blocked(text) from public, anon, authenticated;
revoke all on function leaderboard_block_names() from public, anon, authenticated;
revoke all on function blocked_names_sweep() from public, anon, authenticated;

-- Test and QA accounts never belong on the leaderboard.
insert into blocked_names (name_key, mode) values
  ('testing', 'contains'),
  ('qa', 'contains')
on conflict (name_key) do update set mode = excluded.mode;

-- To block a name, run (with the name as lower case letters and digits):
--   insert into blocked_names (name_key) values ('thename');
-- To block anything containing it, or only the standalone word:
--   insert into blocked_names (name_key, mode) values ('part', 'contains');
--   insert into blocked_names (name_key, mode) values ('word', 'word');
-- To let a name back in:
--   delete from blocked_names where name_key = 'thename';
