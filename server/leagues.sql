-- Football Dice leagues: run this whole file once in Supabase (SQL Editor, New query, paste, Run).
-- Run setup.sql first (already done). Safe to run again.

create table if not exists public.leagues (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 40),
  code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)),
  owner uuid not null default auth.uid() references public.profiles on delete cascade,
  settings jsonb not null default '{}',
  status text not null default 'open' check (status in ('open','season','playoffs','done')),
  created_at timestamptz not null default now()
);
create table if not exists public.league_members (
  league_id uuid not null references public.leagues on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  team text not null default '',
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);

-- Is the signed-in player in this league?
create or replace function public.fd_is_member(l uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from public.league_members where league_id = l and user_id = auth.uid())
$$;

alter table public.leagues enable row level security;
drop policy if exists "members see their leagues" on public.leagues;
create policy "members see their leagues" on public.leagues for select to authenticated using (owner = auth.uid() or public.fd_is_member(id));
drop policy if exists "commissioner changes the league" on public.leagues;
create policy "commissioner changes the league" on public.leagues for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
drop policy if exists "commissioner deletes the league" on public.leagues;
create policy "commissioner deletes the league" on public.leagues for delete to authenticated using (owner = auth.uid());

alter table public.league_members enable row level security;
drop policy if exists "members see members" on public.league_members;
create policy "members see members" on public.league_members for select to authenticated using (public.fd_is_member(league_id));
drop policy if exists "leave before the season" on public.league_members;
create policy "leave before the season" on public.league_members for delete to authenticated
  using (user_id = auth.uid() and exists (select 1 from public.leagues where id = league_id and status = 'open'));

-- Create a league (you join it as commissioner).
create or replace function public.fd_create_league(lname text, lsettings jsonb, lteam text) returns public.leagues
language plpgsql security definer set search_path = public as $$
declare l public.leagues;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  insert into public.leagues (name, settings, owner) values (lname, coalesce(lsettings, '{}'), auth.uid()) returning * into l;
  insert into public.league_members (league_id, user_id, team) values (l.id, auth.uid(), coalesce(lteam, ''));
  return l;
end $$;

-- Join with the code, before the season starts.
create or replace function public.fd_join_league(lcode text, lteam text) returns public.leagues
language plpgsql security definer set search_path = public as $$
declare l public.leagues;
begin
  if auth.uid() is null then raise exception 'sign in first'; end if;
  select * into l from public.leagues where code = upper(trim(lcode));
  if l.id is null then raise exception 'No league has that code'; end if;
  if l.status <> 'open' then raise exception 'That league has already started'; end if;
  insert into public.league_members (league_id, user_id, team) values (l.id, auth.uid(), coalesce(lteam, ''))
    on conflict (league_id, user_id) do update set team = excluded.team;
  return l;
end $$;

-- League members can see every game in their league (for standings and the bracket).
drop policy if exists "league members see league games" on public.games;
create policy "league members see league games" on public.games for select to authenticated
  using (league_id is not null and public.fd_is_member(league_id));

-- One game per schedule slot, so two phones can't create the same game twice.
create unique index if not exists games_league_slot on public.games (league_id, (settings->>'slot')) where league_id is not null;

-- Make a league game (season schedule or a playoff matchup). Any member may call it; a slot is only ever made once.
create or replace function public.fd_make_game(l uuid, a uuid, b uuid, s jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare st text; gid uuid;
begin
  if not public.fd_is_member(l) then raise exception 'not in this league'; end if;
  select status into st from public.leagues where id = l;
  if st not in ('season','playoffs') then raise exception 'the league has not started'; end if;
  if a = b or not exists (select 1 from public.league_members where league_id = l and user_id = a)
           or not exists (select 1 from public.league_members where league_id = l and user_id = b) then
    raise exception 'both players must be in the league';
  end if;
  insert into public.games (p0, p1, created_by, status, settings, league_id)
  values (a, b, a, 'active', s, l)
  on conflict (league_id, (settings->>'slot')) where league_id is not null do nothing
  returning id into gid;
  return gid;
end $$;

-- Game guard (from setup.sql), now also letting either player kick off a scheduled league game.
create or replace function public.fd_game_guard() returns trigger
language plpgsql set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return new; end if;
  if new.p0 <> old.p0 or new.p1 <> old.p1 or new.created_by <> old.created_by or new.league_id is distinct from old.league_id
     or new.settings is distinct from old.settings then
    raise exception 'players and settings cannot be changed';
  end if;
  if new.version <> old.version + 1 then
    raise exception 'stale: the game changed, reload it';
  end if;
  if old.status = 'pending' then
    if new.status in ('active','declined') and me = old.created_by then raise exception 'only the challenged player can answer'; end if;
    if new.status = 'cancelled' and me <> old.created_by then raise exception 'only the challenger can cancel'; end if;
  elsif old.status = 'active' then
    if old.state is null then
      null; -- a scheduled game not started yet: either player may kick it off
    elsif (new.state is distinct from old.state or new.turn is distinct from old.turn or new.status is distinct from old.status)
       and old.turn is distinct from me then
      raise exception 'not your turn';
    end if;
    if old.state is not null and old.turn is distinct from me and (new.plans - me::text) is distinct from (old.plans - me::text) then
      raise exception 'you can only change your own game plan';
    end if;
  else
    raise exception 'this game is finished';
  end if;
  new.updated_at := now();
  return new;
end $$;
