-- Reference snapshot from the supplied project source archive.
-- Not a registered Supabase migration. Do not apply via `supabase db push`.
-- Remote migration history includes 20261207022310_coin_only_economy_and_ad_episode_unlocks.

create table if not exists private.coin_economy_settings (
  setting_key text primary key check (setting_key = 'default'),
  coins_per_ad integer not null check (coins_per_ad = 10),
  daily_ad_limit integer not null check (daily_ad_limit = 5),
  episode_unlock_cost integer not null check (episode_unlock_cost = 40),
  free_episodes_per_drama integer not null check (free_episodes_per_drama = 3),
  ad_unlock_without_coins boolean not null check (ad_unlock_without_coins = true),
  updated_at timestamptz not null default now()
);
insert into private.coin_economy_settings(setting_key,coins_per_ad,daily_ad_limit,episode_unlock_cost,free_episodes_per_drama,ad_unlock_without_coins)
values ('default',10,5,40,3,true)
on conflict (setting_key) do update set
  coins_per_ad=excluded.coins_per_ad,
  daily_ad_limit=excluded.daily_ad_limit,
  episode_unlock_cost=excluded.episode_unlock_cost,
  free_episodes_per_drama=excluded.free_episodes_per_drama,
  ad_unlock_without_coins=excluded.ad_unlock_without_coins,
  updated_at=now();
alter table private.coin_economy_settings enable row level security;
revoke all on private.coin_economy_settings from public,anon,authenticated;
grant usage on schema private to authenticated,service_role;

with ranked as (
  select e.id,row_number() over (partition by e.drama_id order by e.season_number,e.episode_number,e.id) as rn
  from public.episodes e
)
update public.episodes e
set is_free=(ranked.rn<=3),coin_cost=case when ranked.rn<=3 then 0 else 40 end
from ranked where ranked.id=e.id;

alter table public.episodes alter column coin_cost set default 40;
alter table public.episodes alter column is_free set default false;

create or replace function private.enforce_coin_economy_episode_defaults()
returns trigger language plpgsql set search_path=pg_catalog
as $function$
declare v_prior_count integer;
begin
  select count(*) into v_prior_count from public.episodes e
  where e.drama_id=new.drama_id
    and e.id is distinct from new.id
    and (e.season_number,e.episode_number,e.id)<(new.season_number,new.episode_number,new.id);
  new.is_free := (v_prior_count<3);
  new.coin_cost := case when new.is_free then 0 else 40 end;
  return new;
end;
$function$;
drop trigger if exists enforce_coin_economy_episode_defaults on public.episodes;
create trigger enforce_coin_economy_episode_defaults
before insert or update of drama_id,season_number,episode_number,coin_cost,is_free
on public.episodes for each row
execute function private.enforce_coin_economy_episode_defaults();

alter table private.admob_reward_events add column if not exists episode_id text null;
create index if not exists admob_reward_events_user_received_idx
on private.admob_reward_events(user_id,received_at desc);

drop function if exists public.unlock_episode(text);
drop function if exists private.unlock_episode(text);

create function private.unlock_episode(p_episode_id text)
returns table(unlocked boolean,already_unlocked boolean,coins_charged integer,wallet_balance integer)
language plpgsql security definer set search_path=pg_catalog
as $function$
declare
  v_user_id uuid:=auth.uid(); v_cost integer; v_is_free boolean; v_balance integer; v_existing boolean:=false;
begin
  if v_user_id is null then raise exception 'AUTH_REQUIRED' using errcode='28000'; end if;
  select e.coin_cost,e.is_free into v_cost,v_is_free
  from public.episodes e join public.dramas d on d.id=e.drama_id
  where e.id=p_episode_id and e.is_published=true and d.is_published=true
  for share of e,d;
  if not found then raise exception 'EPISODE_NOT_AVAILABLE' using errcode='P0002'; end if;
  insert into public.coin_wallets(user_id) values(v_user_id) on conflict(user_id) do nothing;
  select w.balance into v_balance from public.coin_wallets w where w.user_id=v_user_id for update;
  select exists(select 1 from public.episode_unlocks eu where eu.user_id=v_user_id and eu.episode_id=p_episode_id) into v_existing;
  if v_existing then return query select true,true,0,v_balance; return; end if;
  if v_is_free or v_cost=0 then
    insert into public.episode_unlocks(user_id,episode_id,coins_spent) values(v_user_id,p_episode_id,0)
    on conflict(user_id,episode_id) do nothing;
    return query select true,false,0,v_balance; return;
  end if;
  if v_cost<>40 then raise exception 'INVALID_EPISODE_PRICE' using errcode='22023'; end if;
  if v_balance<v_cost then raise exception 'INSUFFICIENT_COINS' using errcode='P0001'; end if;
  update public.coin_wallets set balance=balance-v_cost,updated_at=now()
  where user_id=v_user_id returning balance into v_balance;
  insert into public.coin_transactions(user_id,amount,transaction_type,reference_id,metadata)
  values(v_user_id,-v_cost,'unlock',p_episode_id,jsonb_build_object('episode_id',p_episode_id));
  insert into public.episode_unlocks(user_id,episode_id,coins_spent)
  values(v_user_id,p_episode_id,v_cost) on conflict(user_id,episode_id) do nothing;
  return query select true,false,v_cost,v_balance;
end;
$function$;
revoke all on function private.unlock_episode(text) from public,anon;
grant execute on function private.unlock_episode(text) to authenticated;

create function public.unlock_episode(p_episode_id text)
returns table(unlocked boolean,already_unlocked boolean,coins_charged integer,wallet_balance integer)
language sql security invoker set search_path=''
as $function$ select * from private.unlock_episode(p_episode_id); $function$;
revoke all on function public.unlock_episode(text) from public,anon;
grant execute on function public.unlock_episode(text) to authenticated;

create or replace function public.unlock_episode_with_ad(
  p_user_id uuid,p_transaction_id text,p_episode_id text,p_ad_unit text,p_reward_amount integer,p_callback_timestamp bigint
)
returns boolean language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_existing_user uuid; v_existing_episode text; v_daily_count integer; v_is_free boolean; v_already_unlocked boolean;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'SERVICE_ROLE_REQUIRED' using errcode='42501'; end if;
  if p_user_id is null or p_transaction_id is null or length(p_transaction_id)<8 or length(p_transaction_id)>200
    or p_episode_id is null or length(p_episode_id)>120 or p_ad_unit is null or p_reward_amount<>10 or p_callback_timestamp is null then
    raise exception 'INVALID_REWARD_CALLBACK' using errcode='22023';
  end if;
  insert into public.coin_wallets(user_id) values(p_user_id) on conflict(user_id) do nothing;
  perform 1 from public.coin_wallets w where w.user_id=p_user_id for update;
  select e.is_free into v_is_free from public.episodes e join public.dramas d on d.id=e.drama_id
  where e.id=p_episode_id and e.is_published=true and d.is_published=true for share of e,d;
  if not found then raise exception 'EPISODE_NOT_AVAILABLE' using errcode='P0002'; end if;
  select e.user_id,e.episode_id into v_existing_user,v_existing_episode
  from private.admob_reward_events e where e.transaction_id=p_transaction_id;
  if found then
    if v_existing_user=p_user_id and v_existing_episode=p_episode_id then return true; end if;
    raise exception 'DUPLICATE_REWARD_TRANSACTION' using errcode='23505';
  end if;
  if v_is_free then raise exception 'EPISODE_ALREADY_FREE' using errcode='22023'; end if;
  select exists(select 1 from public.episode_unlocks u where u.user_id=p_user_id and u.episode_id=p_episode_id) into v_already_unlocked;
  select count(*) into v_daily_count from private.admob_reward_events e
  where e.user_id=p_user_id and e.received_at>=date_trunc('day',now() at time zone 'utc') at time zone 'utc';
  if v_daily_count>=5 then raise exception 'DAILY_AD_REWARD_LIMIT' using errcode='P0001'; end if;
  insert into private.admob_reward_events(transaction_id,user_id,ad_unit,reward_item,reward_amount,callback_timestamp,episode_id)
  values(p_transaction_id,p_user_id,p_ad_unit,'episode_unlock',p_reward_amount,p_callback_timestamp,p_episode_id);
  if not v_already_unlocked then
    insert into public.episode_unlocks(user_id,episode_id,coins_spent)
    values(p_user_id,p_episode_id,0);
  end if;
  return true;
end;
$function$;
revoke all on function public.unlock_episode_with_ad(uuid,text,text,text,integer,bigint) from public,anon,authenticated;
grant execute on function public.unlock_episode_with_ad(uuid,text,text,text,integer,bigint) to service_role;

drop table if exists public.vip_subscriptions cascade;
