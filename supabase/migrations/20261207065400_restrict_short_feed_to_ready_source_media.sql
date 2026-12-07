drop policy if exists "Published shorts are publicly readable" on public.short_clips;
drop policy if exists "Authenticated users can read published or admin shorts" on public.short_clips;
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
    join public.episode_media em on em.episode_id = e.id and em.status = 'ready'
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
