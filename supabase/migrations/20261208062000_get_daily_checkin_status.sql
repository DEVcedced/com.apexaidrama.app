grant usage on schema private to authenticated;
grant select on private.daily_checkin_claims to authenticated;
drop policy if exists daily_checkin_claims_select_own on private.daily_checkin_claims;
create policy daily_checkin_claims_select_own
on private.daily_checkin_claims
for select
to authenticated
using (user_id = (select auth.uid()));

grant select on private.admob_reward_events to authenticated;
drop policy if exists admob_reward_events_select_own on private.admob_reward_events;
create policy admob_reward_events_select_own
on private.admob_reward_events
for select
to authenticated
using (user_id = (select auth.uid()));

drop function if exists public.get_daily_checkin_status();
create function public.get_daily_checkin_status()
returns table(streak_day integer, claimed_today boolean, ads_used_today integer)
language sql
security invoker
set search_path = ''
as $function$
  select
    case
      when latest.claim_date = today.utc_date then least(7, greatest(1, latest.streak_day::integer))
      when latest.claim_date = today.utc_date - 1 then least(7, greatest(1, latest.streak_day::integer + 1))
      else 1
    end as streak_day,
    coalesce(latest.claim_date = today.utc_date, false) as claimed_today,
    coalesce((
      select count(*)::integer
      from private.admob_reward_events e
      where e.user_id = (select auth.uid())
        and e.received_at >= (today.utc_date::timestamp at time zone 'utc')
    ), 0) as ads_used_today
  from (select (now() at time zone 'utc')::date as utc_date) today
  left join lateral (
    select c.claim_date, c.streak_day
    from private.daily_checkin_claims c
    where c.user_id = (select auth.uid())
    order by c.claim_date desc
    limit 1
  ) latest on true;
$function$;

revoke all on function public.get_daily_checkin_status() from public;
revoke all on function public.get_daily_checkin_status() from anon;
grant execute on function public.get_daily_checkin_status() to authenticated;
