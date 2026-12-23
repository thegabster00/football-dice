-- Football Dice friends and online status: run this whole file once in Supabase (SQL Editor, New query, paste, Run).
-- Safe to run again.

-- When each player last had the app open (updated about once a minute while it's open).
alter table public.profiles add column if not exists last_seen timestamptz;
create or replace function public.fd_touch() returns void
language sql security definer set search_path = public as $$
  update public.profiles set last_seen = now() where id = auth.uid()
$$;

-- Friends: a asked, b answers. Accepted rows are friendships either way round.
create table if not exists public.friends (
  a uuid not null default auth.uid() references public.profiles on delete cascade,
  b uuid not null references public.profiles on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a <> b)
);
alter table public.friends enable row level security;
drop policy if exists "see my friend rows" on public.friends;
create policy "see my friend rows" on public.friends for select to authenticated using (auth.uid() in (a, b));
drop policy if exists "send a request" on public.friends;
create policy "send a request" on public.friends for insert to authenticated
  with check (a = auth.uid() and status = 'pending'
              -- no request if they already asked you (accept theirs instead)
              and not exists (select 1 from public.friends f where f.a = friends.b and f.b = auth.uid()));
drop policy if exists "accept a request" on public.friends;
create policy "accept a request" on public.friends for update to authenticated
  using (b = auth.uid()) with check (b = auth.uid() and status = 'accepted');
drop policy if exists "remove a friend" on public.friends;
create policy "remove a friend" on public.friends for delete to authenticated using (auth.uid() in (a, b));
