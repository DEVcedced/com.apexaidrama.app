create unique index if not exists watch_progress_user_episode_uidx
  on public.watch_progress (user_id, episode_id);

create unique index if not exists watchlist_user_drama_uidx
  on public.watchlist (user_id, drama_id);
