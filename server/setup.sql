-- Football Dice multiplayer: run this whole file once in Supabase (SQL Editor, New query, paste, Run).
-- Safe to run again: it only adds what is missing.

-- Players: one row per account, made automatically at sign-up from the chosen username.
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,16}$'),
  display text not null,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "players can see players" on public.profiles;
create policy "players can see players" on public.profiles for select to authenticated using (true);

create or replace function public.fd_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username, display)
  values (new.id, lower(new.raw_user_meta_data->>'username'),
          coalesce(nullif(new.raw_user_meta_data->>'display', ''), new.raw_user_meta_data->>'username'));
  return new;
end $$;
drop trigger if exists fd_on_signup on auth.users;
create trigger fd_on_signup after insert on auth.users for each row execute function public.fd_new_user();

-- Games: p0 is away (left), p1 is home (right). state is the whole game, turn is whose move it is.
create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  p0 uuid not null references public.profiles on delete cascade,
  p1 uuid not null references public.profiles on delete cascade,
  created_by uuid not null default auth.uid() references public.profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending','active','over','declined','cancelled')),
  turn uuid references public.profiles,
  state jsonb,
  settings jsonb not null default '{}',
  plans jsonb not null default '{}',
  version int not null default 0,
  league_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (p0 <> p1)
);
create index if not exists games_p0 on public.games (p0);
create index if not exists games_p1 on public.games (p1);
alter table public.games enable row level security;
drop policy if exists "players see their games" on public.games;
create policy "players see their games" on public.games for select to authenticated using (auth.uid() in (p0, p1));
drop policy if exists "players start games" on public.games;
create policy "players start games" on public.games for insert to authenticated
  with check (created_by = auth.uid() and auth.uid() in (p0, p1) and status = 'pending');
drop policy if exists "players update their games" on public.games;
create policy "players update their games" on public.games for update to authenticated
  using (auth.uid() in (p0, p1)) with check (auth.uid() in (p0, p1));

-- House rules for every change to a game:
--  * each save must be based on the latest version (no overwriting the other player's move);
--  * only the player whose turn it is may change the game itself; the other player may only change their own defensive plan;
--  * only the challenged player accepts or declines; the challenger may cancel while it is pending.
create or replace function public.fd_game_guard() returns trigger
language plpgsql set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then return new; end if; -- server-side changes
  if new.p0 <> old.p0 or new.p1 <> old.p1 or new.created_by <> old.created_by then
    raise exception 'players cannot be changed';
  end if;
  if new.version <> old.version + 1 then
    raise exception 'stale: the game changed, reload it';
  end if;
  if old.status = 'pending' then
    if new.status in ('active','declined') and me = old.created_by then raise exception 'only the challenged player can answer'; end if;
    if new.status = 'cancelled' and me <> old.created_by then raise exception 'only the challenger can cancel'; end if;
  elsif old.status = 'active' then
    if (new.state is distinct from old.state or new.turn is distinct from old.turn or new.status is distinct from old.status)
       and old.turn is distinct from me then
      raise exception 'not your turn';
    end if;
    if old.turn is distinct from me and (new.plans - me::text) is distinct from (old.plans - me::text) then
      raise exception 'you can only change your own game plan';
    end if;
  else
    raise exception 'this game is finished';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists fd_game_guard on public.games;
create trigger fd_game_guard before update on public.games for each row execute function public.fd_game_guard();

-- Push notification subscriptions, one per device.
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  endpoint text not null unique,
  sub jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.push_subs enable row level security;
drop policy if exists "own devices" on public.push_subs;
create policy "own devices" on public.push_subs for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The notification sender's signing keys. Row security is on with no rules, so only the server can read it.
create table if not exists public.vapid (
  id int primary key default 1 check (id = 1),
  public_key text not null,
  private_jwk jsonb not null
);
alter table public.vapid enable row level security;

-- Let the app see game changes live.
do $$ begin
  alter publication supabase_realtime add table public.games;
exception when duplicate_object then null; when undefined_object then null; end $$;
