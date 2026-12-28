-- Chanjman sa a te aplike dirèkteman sou baz done a (27 desanm), san fichye nan pwojè a.
-- Fichye sa a rekipere l nan istwa migrasyon yo pou pwojè a ak baz done a rete menm jan.
CREATE OR REPLACE FUNCTION public.top10_songs(p_exclude uuid[] DEFAULT '{}'::uuid[], p_limit integer DEFAULT 10)
 RETURNS TABLE(song_id uuid, plays bigint, streams bigint, score bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select s.id,
         s.play_count::bigint,
         s.streams::bigint,
         s.listen_count::bigint as score
  from public.songs s
  join public.profiles a on a.id = s.artist_id and a.status = 'approved' and a.archived_at is null
  where s.archived_at is null
    and not (s.id = any (coalesce(p_exclude, '{}')))
  order by s.listen_count desc, s.play_count desc, s.created_at desc
  limit least(greatest(coalesce(p_limit, 10), 1), 50);
$function$;
