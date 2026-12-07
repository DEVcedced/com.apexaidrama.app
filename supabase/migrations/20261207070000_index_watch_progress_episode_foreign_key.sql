-- Supports the composite foreign key to public.episodes (drama_id, id)
-- and efficient cascade checks when an episode is removed.
create index if not exists watch_progress_drama_episode_idx
on public.watch_progress (drama_id, episode_id);
