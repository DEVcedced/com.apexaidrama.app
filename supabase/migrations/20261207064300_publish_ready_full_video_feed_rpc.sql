create or replace function public.get_full_video_feed(
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id text,
  drama_id text,
  season_number integer,
  episode_number integer,
  title text,
  synopsis text,
  duration_seconds integer,
  coin_cost integer,
  is_free boolean,
  drama_title text,
  drama_genre text,
  poster_url text,
  backdrop_url text
)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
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
    d.title,
    d.genre,
    d.poster_url,
    d.backdrop_url
  from public.episodes e
  join public.dramas d on d.id = e.drama_id
  join public.episode_media em on em.episode_id = e.id and em.status = 'ready'
  where e.is_published = true
    and d.is_published = true
  order by e.created_at desc, e.id
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.get_full_video_feed(integer, integer) from public;
grant execute on function public.get_full_video_feed(integer, integer) to anon, authenticated;
