-- Run this ONCE in Supabase → SQL Editor.
-- Players and cells are readable by everyone. Writes only happen through the
-- two functions below, so the app can't edit or delete rows directly.

create table if not exists players (
  id text primary key,
  name text not null,
  color text not null,
  created_at timestamptz default now()
);

create table if not exists cells (
  q int not null,
  r int not null,
  owner_id text not null references players(id) on delete cascade,
  claimed_at bigint not null,
  primary key (q, r)
);
create index if not exists cells_owner_idx on cells(owner_id);

alter table players enable row level security;
alter table cells enable row level security;

drop policy if exists "players are public" on players;
drop policy if exists "cells are public" on cells;
create policy "players are public" on players for select using (true);
create policy "cells are public" on cells for select using (true);

create or replace function upsert_player(p_id text, p_name text, p_color text)
returns void language sql security definer set search_path = public as $$
  insert into players(id, name, color)
  values (p_id, left(p_name, 20), p_color)
  on conflict (id) do update set name = excluded.name, color = excluded.color;
$$;

-- Takes every listed cell for p_player. Returns how many were claimed and how
-- many of those belonged to someone else.
create or replace function claim_cells(p_player text, p_cells jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n int := jsonb_array_length(p_cells);
  stolen int;
begin
  if n > 3000 then raise exception 'too many cells'; end if;
  if not exists (select 1 from players where id = p_player) then
    raise exception 'unknown player';
  end if;

  select count(*) into stolen
  from cells x
  join (select (c->>'q')::int as q, (c->>'r')::int as r from jsonb_array_elements(p_cells) c) i
    on x.q = i.q and x.r = i.r
  where x.owner_id <> p_player;

  insert into cells(q, r, owner_id, claimed_at)
  select (c->>'q')::int, (c->>'r')::int, p_player, (extract(epoch from now()) * 1000)::bigint
  from jsonb_array_elements(p_cells) c
  on conflict (q, r) do update
    set owner_id = excluded.owner_id, claimed_at = excluded.claimed_at;

  return jsonb_build_object('total', n, 'taken', stolen);
end;
$$;

create or replace view leaderboard as
  select p.id as owner_id, p.name, p.color, count(*) as cells
  from cells c join players p on p.id = c.owner_id
  group by p.id, p.name, p.color;
grant select on leaderboard to anon;

grant execute on function upsert_player(text, text, text) to anon;
grant execute on function claim_cells(text, jsonb) to anon;
