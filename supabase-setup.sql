-- APEX AI DRAMA: run once in Supabase > SQL Editor > New query > Run

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  coins int not null default 0,
  bonus int not null default 0,
  streak int not null default 0,
  last_checkin date,
  created_at timestamptz default now()
);
create table public.sub_profiles (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  name text not null, emoji text, color text
);
create table public.my_list (
  user_id uuid references auth.users on delete cascade,
  drama_id int, primary key (user_id, drama_id)
);
create table public.watch_earned (
  user_id uuid references auth.users on delete cascade,
  short_key text, primary key (user_id, short_key)
);
create table public.unlocked (
  user_id uuid references auth.users on delete cascade,
  drama_id int, ep int, primary key (user_id, drama_id, ep)
);

alter table public.profiles enable row level security;
alter table public.sub_profiles enable row level security;
alter table public.my_list enable row level security;
alter table public.watch_earned enable row level security;
alter table public.unlocked enable row level security;

-- Users can READ their own wallet but never edit coins directly (anti-cheat)
create policy "own profile read" on public.profiles for select using (auth.uid() = id);
create policy "own unlocked read" on public.unlocked for select using (auth.uid() = user_id);
create policy "own sub_profiles" on public.sub_profiles for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own my_list" on public.my_list for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- New account: create wallet with 100 welcome coins + first profile
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare n text := coalesce(new.raw_user_meta_data->>'name', split_part(new.email,'@',1));
begin
  insert into profiles (id, name, coins) values (new.id, n, 100);
  insert into sub_profiles (user_id, name, emoji, color) values (new.id, n, '😎', '#3a2a0a');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- +2 coins once per short (server decides, client cannot cheat the amount)
create function public.earn_coins(p_key text) returns int
language plpgsql security definer set search_path = public as $$
declare c int;
begin
  insert into watch_earned (user_id, short_key) values (auth.uid(), p_key) on conflict do nothing;
  if found then update profiles set coins = coins + 2 where id = auth.uid(); end if;
  select coins into c from profiles where id = auth.uid();
  return c;
end $$;

-- Spend 50 coins to unlock episode 11+
create function public.unlock_episode(p_drama int, p_ep int) returns int
language plpgsql security definer set search_path = public as $$
declare c int;
begin
  if p_ep <= 10 or exists (select 1 from unlocked where user_id = auth.uid() and drama_id = p_drama and ep = p_ep) then
    select coins into c from profiles where id = auth.uid(); return c;
  end if;
  update profiles set coins = coins - 50 where id = auth.uid() and coins >= 50 returning coins into c;
  if c is null then raise exception 'not enough coins'; end if;
  insert into unlocked values (auth.uid(), p_drama, p_ep);
  return c;
end $$;

-- Daily check-in: 7-day streak rewards
create function public.daily_checkin() returns int
language plpgsql security definer set search_path = public as $$
declare p profiles; r int[] := array[10,15,20,30,40,50,100]; s int;
begin
  select * into p from profiles where id = auth.uid();
  if p.last_checkin = current_date then raise exception 'already claimed'; end if;
  s := case when p.last_checkin = current_date - 1 then p.streak % 7 else 0 end;
  update profiles set coins = coins + r[s + 1], streak = s + 1, last_checkin = current_date where id = auth.uid();
  return r[s + 1];
end $$;

revoke execute on function public.earn_coins, public.unlock_episode, public.daily_checkin from public, anon;
grant execute on function public.earn_coins, public.unlock_episode, public.daily_checkin to authenticated;
