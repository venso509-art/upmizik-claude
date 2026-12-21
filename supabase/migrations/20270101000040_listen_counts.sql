-- =====================================================================
-- Ekout ak stream klè pou atis yo
-- 1. song_public_counts(): sa paj chante a montre
--      ekout = tout koute (konekte oswa non, kèlkeswa tan an)
--      stream = koute ki rive 30 s pa yon moun konekte (pa atis la menm, pa admin,
--               pa plis pase limit pa jou a, pa sispèk). Se yo ki ka peye.
-- 2. my_song_listen_breakdown(): tablo "Chak chante" sou paj Estatistik la,
--    pou atis la wè kote chak koute ale, ak konbyen tan moun koute l
--    (an tout ak an mwayèn). Pa gen idantite koutè ladan l.
--    Tan an mezire pa sèvè a depi sistèm peman an te kòmanse: ansyen koute yo pa gen tan.
-- Top 10 ak nivo atis yo PA chanje (play_count rete menm jan an).
-- =====================================================================

-- ---------- 1. Chif piblik yon chante ----------
create or replace function public.song_public_counts(p_song_ids uuid[])
returns table (song_id uuid, listens bigint, streams bigint)
language sql
stable
security definer set search_path = ''
as $$
  select s.id,
         (select count(*) from public.song_plays p where p.song_id = s.id),
         (select count(*) from public.valid_streams v
           where v.song_id = s.id and v.status in ('valid', 'unpaid_plan'))
  from public.songs s
  where s.id = any (p_song_ids[1:100])
    and s.archived_at is null;
$$;
revoke execute on function public.song_public_counts(uuid[]) from public;
grant execute on function public.song_public_counts(uuid[]) to anon, authenticated;

-- ---------- 2. Detay pa chante pou atis la ----------
-- Chak koute tonbe nan YON sèl kategori:
--   streams        koute 30 s+ pa moun konekte, ki konte (valid oswa atis la te san plan)
--   visitors       moun ki pa konekte (visitors_30s = sa ki te rive 30 s)
--   short          moun konekte ki kanpe anvan 30 s
--   own            atis la menm, yon atis ki nan feat la, oswa yon admin
--   daily_limit    plis pase limit stream pa moun pa jou a
--   review         an verifikasyon (sispèk)
--   other          imèl pa konfime, rejte
drop function if exists public.my_song_listen_breakdown(integer);
create function public.my_song_listen_breakdown(p_days integer default 30)
returns table (
  song_id uuid, title text, listens bigint, streams bigint, visitors bigint, visitors_30s bigint,
  short bigint, own bigint, daily_limit bigint, review bigint, other bigint,
  listened_seconds bigint, avg_seconds integer, timed_listens bigint
)
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_from timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 3650));
begin
  if v_uid is null then
    raise exception 'Login required' using errcode = '42501';
  end if;
  return query
  select s.id, s.title,
         count(p.id),
         count(p.id) filter (where p.stream_status in ('valid', 'unpaid_plan')),
         count(p.id) filter (where p.user_id is null),
         count(p.id) filter (where p.user_id is null and p.stream_status = 'visitor'),
         count(p.id) filter (where p.user_id is not null and p.stream_status is null),
         count(p.id) filter (where p.stream_status in ('own_track', 'admin')),
         count(p.id) filter (where p.stream_status = 'daily_limit'),
         count(p.id) filter (where p.stream_status = 'under_review'),
         count(p.id) filter (where p.user_id is not null
                               and p.stream_status is not null
                               and p.stream_status not in ('valid', 'unpaid_plan', 'own_track', 'admin', 'daily_limit', 'under_review')),
         (coalesce(sum(p.listened_ms), 0) / 1000)::bigint,
         coalesce(round(avg(p.listened_ms) filter (where p.heartbeats > 0) / 1000.0), 0)::integer,
         count(p.id) filter (where p.heartbeats > 0)
  from public.songs s
  left join public.song_plays p on p.song_id = s.id and p.started_at >= v_from
  where s.artist_id = v_uid
  group by s.id, s.title
  order by count(p.id) desc, s.title;
end;
$$;
revoke execute on function public.my_song_listen_breakdown(integer) from public, anon;
grant execute on function public.my_song_listen_breakdown(integer) to authenticated;
