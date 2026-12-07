drop view if exists public.full_video_feed;

grant select (episode_id, status) on public.episode_media to anon;

drop policy if exists "Public can read ready published media status" on public.episode_media;
create policy "Public can read ready published media status"
on public.episode_media
for select
to anon
using (
  status = 'ready'
  and exists (
    select 1
    from public.episodes e
    join public.dramas d on d.id = e.drama_id
    where e.id = episode_media.episode_id
      and e.is_published = true
      and d.is_published = true
  )
);

create view public.full_video_feed
with (security_invoker = true, security_barrier = true)
as
select
  e.id,
  e.drama_id,
  e.season_number,
  e.episode_number,
  e.title,
  e.synopsis,
  e.duration_seconds,
  e.coin_cost,
  e.is_free,
  d.title as drama_title,
  d.genre as drama_genre,
  d.poster_url,
  d.backdrop_url,
  e.created_at
from public.episodes e
join public.dramas d on d.id = e.drama_id
join public.episode_media em on em.episode_id = e.id and em.status = 'ready'
where e.is_published = true
  and d.is_published = true;

revoke all on public.full_video_feed from public;
grant select on public.full_video_feed to anon, authenticated;
