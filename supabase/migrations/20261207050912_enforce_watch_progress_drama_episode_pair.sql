create unique index if not exists episodes_drama_id_id_uidx
  on public.episodes (drama_id, id);

alter table public.watch_progress
  drop constraint if exists watch_progress_drama_id_fkey,
  drop constraint if exists watch_progress_episode_id_fkey;

alter table public.watch_progress
  add constraint watch_progress_drama_episode_fkey
  foreign key (drama_id, episode_id)
  references public.episodes (drama_id, id)
  on delete cascade;
