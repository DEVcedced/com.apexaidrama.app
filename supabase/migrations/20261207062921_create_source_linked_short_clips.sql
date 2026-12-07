create table public.short_clips (
  id uuid primary key default gen_random_uuid(),
  episode_id text not null references public.episodes(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 180),
  description text not null default '' check (char_length(description) <= 2000),
  thumbnail_url text,
  start_seconds integer not null check (start_seconds >= 0),
  end_seconds integer not null check (end_seconds > start_seconds),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint short_clips_source_range_unique unique (episode_id, start_seconds, end_seconds)
);

create index short_clips_published_feed_idx
  on public.short_clips (created_at desc, id)
  where is_published = true;

create index short_clips_episode_source_idx
  on public.short_clips (episode_id, start_seconds);

create or replace function private.validate_short_clip_source()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  source_duration integer;
  source_media_ready boolean;
begin
  select e.duration_seconds
    into source_duration
    from public.episodes e
   where e.id = new.episode_id;

  if not found then
    raise exception 'SHORT_CLIP_SOURCE_EPISODE_NOT_FOUND'
      using errcode = '23503';
  end if;

  if source_duration is not null and new.end_seconds > source_duration then
    raise exception 'SHORT_CLIP_RANGE_EXCEEDS_EPISODE_DURATION'
      using errcode = '23514';
  end if;

  if new.is_published then
    select exists (
      select 1
        from public.episode_media em
       where em.episode_id = new.episode_id
         and em.status = 'ready'
    ) into source_media_ready;

    if not source_media_ready then
      raise exception 'SHORT_CLIP_SOURCE_MEDIA_NOT_READY'
        using errcode = '23514';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.validate_short_clip_source() from public, anon, authenticated;

create trigger short_clips_validate_source
before insert or update of episode_id, start_seconds, end_seconds, is_published
on public.short_clips
for each row execute function private.validate_short_clip_source();

alter table public.short_clips enable row level security;

grant select on public.short_clips to anon, authenticated;
grant insert, update, delete on public.short_clips to authenticated;

create policy "Published shorts are readable"
on public.short_clips
for select
to anon, authenticated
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

create policy "Admins can read all shorts"
on public.short_clips
for select
to authenticated
using (
  exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  )
);

create policy "Admins can create shorts"
on public.short_clips
for insert
to authenticated
with check (
  exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  )
);

create policy "Admins can update shorts"
on public.short_clips
for update
to authenticated
using (
  exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  )
);

create policy "Admins can delete shorts"
on public.short_clips
for delete
to authenticated
using (
  exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  )
);