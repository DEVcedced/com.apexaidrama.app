-- Reference snapshot from the supplied project source archive.
-- Not a registered Supabase migration. Do not apply via `supabase db push`.
-- Remote migration history includes 20261207020655_secure_rewards_and_daily_checkin.

create table if not exists private.daily_checkin_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  claim_date date not null,
  streak_day smallint not null check (streak_day between 1 and 7),
  reward_amount integer not null check (reward_amount > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, claim_date)
);

create table if not exists private.admob_reward_events (
  transaction_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  ad_unit text not null,
  reward_item text not null,
  reward_amount integer not null check (reward_amount = 10),
  callback_timestamp bigint not null,
  received_at timestamptz not null default now()
);

alter table private.daily_checkin_claims enable row level security;
alter table private.admob_reward_events enable row level security;
revoke all on private.daily_checkin_claims from public, anon, authenticated;
revoke all on private.admob_reward_events from public, anon, authenticated;
grant usage on schema private to authenticated, service_role;

create or replace function private.claim_daily_checkin()
returns table(reward_amount integer, wallet_balance integer, streak_day integer)
language plpgsql security definer set search_path = pg_catalog
as $function$
declare
  v_user_id uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  v_last_date date;
  v_streak integer := 1;
  v_reward integer;
  v_balance integer;
begin
  if v_user_id is null then raise exception 'AUTH_REQUIRED' using errcode = '28000'; end if;
  select max(c.claim_date) into v_last_date from private.daily_checkin_claims c where c.user_id = v_user_id;
  if v_last_date = v_today then
    raise exception 'CHECKIN_ALREADY_CLAIMED' using errcode = '23505';
  elsif v_last_date = v_today - 1 then
    select c.streak_day + 1 into v_streak from private.daily_checkin_claims c
    where c.user_id = v_user_id and c.claim_date = v_last_date;
    v_streak := least(coalesce(v_streak, 1), 7);
  end if;
  v_reward := (array[10,15,20,30,40,50,100])[v_streak];
  insert into public.coin_wallets(user_id) values (v_user_id) on conflict (user_id) do nothing;
  select w.balance into v_balance from public.coin_wallets w where w.user_id = v_user_id for update;
  insert into private.daily_checkin_claims(user_id, claim_date, streak_day, reward_amount)
  values (v_user_id, v_today, v_streak, v_reward);
  update public.coin_wallets set balance = balance + v_reward,
    lifetime_earned = lifetime_earned + v_reward, updated_at = now()
  where user_id = v_user_id returning balance into v_balance;
  insert into public.coin_transactions(user_id, amount, transaction_type, reference_id, metadata)
  values (v_user_id, v_reward, 'daily_checkin', v_today::text, jsonb_build_object('streak_day', v_streak));
  return query select v_reward, v_balance, v_streak;
end;
$function$;
revoke all on function private.claim_daily_checkin() from public, anon;
grant execute on function private.claim_daily_checkin() to authenticated;

create or replace function public.claim_daily_checkin()
returns table(reward_amount integer, wallet_balance integer, streak_day integer)
language sql security invoker set search_path = ''
as $function$ select * from private.claim_daily_checkin(); $function$;
revoke all on function public.claim_daily_checkin() from public, anon;
grant execute on function public.claim_daily_checkin() to authenticated;

create or replace function public.credit_ad_reward(
  p_user_id uuid,p_transaction_id text,p_ad_unit text,p_reward_item text,p_reward_amount integer,p_callback_timestamp bigint
)
returns integer language plpgsql security definer set search_path=pg_catalog
as $function$
declare v_balance integer; v_today_count integer; v_existing_user uuid;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then raise exception 'SERVICE_ROLE_REQUIRED' using errcode='42501'; end if;
  if p_user_id is null or p_transaction_id is null or length(p_transaction_id)<8 or length(p_transaction_id)>200
    or p_ad_unit is null or p_reward_item<>'coins' or p_reward_amount<>10 or p_callback_timestamp is null then
    raise exception 'INVALID_REWARD_CALLBACK' using errcode='22023';
  end if;
  insert into public.coin_wallets(user_id) values(p_user_id) on conflict(user_id) do nothing;
  select w.balance into v_balance from public.coin_wallets w where w.user_id=p_user_id for update;
  select e.user_id into v_existing_user from private.admob_reward_events e where e.transaction_id=p_transaction_id;
  if found then
    if v_existing_user=p_user_id then return v_balance; end if;
    raise exception 'DUPLICATE_REWARD_TRANSACTION' using errcode='23505';
  end if;
  select count(*) into v_today_count from private.admob_reward_events e
  where e.user_id=p_user_id and e.received_at>=date_trunc('day',now() at time zone 'utc') at time zone 'utc';
  if v_today_count>=5 then raise exception 'DAILY_AD_REWARD_LIMIT' using errcode='P0001'; end if;
  insert into private.admob_reward_events(transaction_id,user_id,ad_unit,reward_item,reward_amount,callback_timestamp)
  values(p_transaction_id,p_user_id,p_ad_unit,p_reward_item,p_reward_amount,p_callback_timestamp);
  update public.coin_wallets set balance=balance+p_reward_amount,lifetime_earned=lifetime_earned+p_reward_amount,updated_at=now()
  where user_id=p_user_id returning balance into v_balance;
  insert into public.coin_transactions(user_id,amount,transaction_type,reference_id,idempotency_key,metadata)
  values(p_user_id,p_reward_amount,'reward',p_transaction_id,p_transaction_id,jsonb_build_object('provider','admob','ad_unit',p_ad_unit));
  return v_balance;
end;
$function$;
revoke all on function public.credit_ad_reward(uuid,text,text,text,integer,bigint) from public,anon,authenticated;
grant execute on function public.credit_ad_reward(uuid,text,text,text,integer,bigint) to service_role;
grant execute on function public.credit_ad_reward(uuid,text,text,text,integer,bigint) to service_role;

