drop policy if exists "Published shorts are readable" on public.short_clips;
drop policy if exists "Admins can read all shorts" on public.short_clips;

create policy "Published shorts are publicly readable"
on public.short_clips
for select
to anon
using (
  is_published = true
  and exists (
    select 1
      from public.episodes e
      join public.dramas d on d.id = e.drama_id
     where e.id = short_clips.episode_id
       and e.is_published = true
       and d.is_published = true
  )
);

create policy "Authenticated users can read published or admin shorts"
on public.short_clips
for select
to authenticated
using (
  (
    is_published = true
    and exists (
      select 1
        from public.episodes e
        join public.dramas d on d.id = e.drama_id
       where e.id = short_clips.episode_id
         and e.is_published = true
         and d.is_published = true
    )
  )
  or exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  )
);

create or replace function private.prevent_short_clip_duration_shrink()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
begin
  if new.duration_seconds is not null and exists (
    select 1
      from public.short_clips sc
     where sc.episode_id = old.id
       and sc.end_seconds > new.duration_seconds
  ) then
    raise exception 'EPISODE_DURATION_SHORTER_THAN_EXISTING_SHORT_CLIP'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.prevent_short_clip_duration_shrink() from public, anon, authenticated;

create trigger episodes_preserve_short_clip_ranges
before update of duration_seconds on public.episodes
for each row execute function private.prevent_short_clip_duration_shrink();