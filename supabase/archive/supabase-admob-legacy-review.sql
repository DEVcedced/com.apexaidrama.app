-- Run in Supabase SQL Editor (after supabase-setup.sql): rewarded-ad coins, max 5 per day
alter table public.profiles add column if not exists ad_day date, add column if not exists ad_count int not null default 0;
create or replace function public.reward_ad() returns int
language plpgsql security definer set search_path = public as $$
declare c int;
begin
  update profiles set
    ad_count = case when ad_day = current_date then ad_count + 1 else 1 end,
    ad_day = current_date, coins = coins + 10
  where id = auth.uid() and (ad_day is distinct from current_date or ad_count < 5)
  returning coins into c;
  if c is null then raise exception 'daily ad limit'; end if;
  return c;
end $$;
revoke execute on function public.reward_ad from public, anon;
grant execute on function public.reward_ad to authenticated;
