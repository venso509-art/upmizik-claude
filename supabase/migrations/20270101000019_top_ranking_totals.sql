-- =====================================================================
-- Klasman Top 3 (otomatik) + Top 10: TOTAL ekout + stream.
-- Anvan: lòd la te kalkile ak ekout 30 jou + don, men sit la te montre total ekout yo,
-- sa ki te fè lis la sanble an dezòd. Kounye a lòd la = chif ki parèt la, toujou.
-- Menm total = chante ki pi nouvo a anlè.
-- =====================================================================

drop function if exists public.top10_songs(uuid[]);

create function public.top10_songs(p_exclude uuid[] default '{}', p_limit integer default 10)
returns table (song_id uuid, plays bigint, streams bigint, score bigint)
language sql
stable
security definer set search_path = ''
as $$
  select s.id,
         s.play_count::bigint,
         s.streams::bigint,
         (s.play_count + s.streams)::bigint as score
  from public.songs s
  join public.profiles a on a.id = s.artist_id and a.status = 'approved' and a.archived_at is null
  where s.archived_at is null
    and not (s.id = any (coalesce(p_exclude, '{}')))
  order by score desc, s.play_count desc, s.created_at desc
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

grant execute on function public.top10_songs(uuid[], integer) to anon, authenticated;
