create or replace view public.full_video_feed
with (security_barrier = true)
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

revoke all on function public.get_full_video_feed(integer, integer) from public, anon, authenticated;
drop function public.get_full_video_feed(integer, integer);
