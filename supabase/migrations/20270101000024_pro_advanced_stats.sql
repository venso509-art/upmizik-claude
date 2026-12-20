-- =====================================================================
-- AVANTAJ PRO: ESTATISTIK AVANSE
--   1. Lè yo koute w: jou × lè (lè Ayiti)
--   2. Ayiti vs dyaspora: fizo orè telefòn nan (egz: America/New_York) anrejistre ak chak ekout
--      apati kounye a. Se pa yon adrès, se pa yon vil: sèlman zòn lè a.
--   3. Kiyès ki koute w: moun diferan, nouvo vs fidèl, kont vs vizitè, 10 pi gwo fanatik (non piblik sèlman)
--   4. Pwogrè chak semenn pou chak chante
-- Tout fonksyon yo: SÈLMAN pou atis Pro a li menm (auth.uid()), sou pwòp chante l yo.
-- "Ekout" isit la = ekout reyèl (omwen 5 segonn).
-- =====================================================================

alter table public.song_plays add column if not exists tz text check (char_length(tz) <= 64);

-- Navigatè a voye fizo orè a touswit apre start_play (yon sèl fwa, nan premye minit lan)
create function public.set_play_tz(p_play_id uuid, p_tz text)
returns void
language sql
security definer set search_path = ''
as $$
  update public.song_plays
  set tz = left(p_tz, 64)
  where id = p_play_id
    and tz is null
    and started_at > now() - interval '2 minutes'
    and p_tz ~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){0,2}$';
$$;
grant execute on function public.set_play_tz(uuid, text) to anon, authenticated;

-- Garde: atis Pro a sèlman
create function public.require_pro_artist()
returns uuid
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.has_pro_analytics(v_uid) then
    raise exception 'Estatistik avanse yo se yon avantaj Atis Pro';
  end if;
  return v_uid;
end;
$$;

-- 1. Lè yo koute w (jou 0 = dimanch)
create function public.pro_stats_hours(p_days integer default 90)
returns table (dow integer, hour integer, plays bigint)
language sql
stable
security definer set search_path = ''
as $$
  select extract(dow from p.started_at at time zone 'America/Port-au-Prince')::integer,
         extract(hour from p.started_at at time zone 'America/Port-au-Prince')::integer,
         count(*)
  from public.song_plays p
  where p.artist_id = public.require_pro_artist()
    and p.is_real
    and p.started_at > now() - make_interval(days => least(greatest(p_days, 7), 365))
  group by 1, 2;
$$;
grant execute on function public.pro_stats_hours(integer) to authenticated;

-- 2. Zòn yo (fizo orè). tz null = ekout ki fèt anvan nou te kòmanse anrejistre l
create function public.pro_stats_timezones(p_days integer default 90)
returns table (tz text, plays bigint)
language sql
stable
security definer set search_path = ''
as $$
  select p.tz, count(*)
  from public.song_plays p
  where p.artist_id = public.require_pro_artist()
    and p.is_real
    and p.started_at > now() - make_interval(days => least(greatest(p_days, 7), 365))
  group by p.tz;
$$;
grant execute on function public.pro_stats_timezones(integer) to authenticated;

-- 3. Kiyès ki koute w
create function public.pro_stats_listeners(p_days integer default 30)
returns table (listeners bigint, accounts bigint, visitors bigint, new_listeners bigint, returning_listeners bigint)
language sql
stable
security definer set search_path = ''
as $$
  with me as (select public.require_pro_artist() as id),
  plays as (
    select coalesce('u:' || p.user_id::text, 'v:' || p.visitor_id::text, 'i:' || p.ip_hash) as who,
           p.user_id is not null as is_account,
           p.started_at
    from public.song_plays p, me
    where p.artist_id = me.id and p.is_real
      and coalesce(p.user_id::text, p.visitor_id::text, p.ip_hash) is not null
  ),
  win as (select distinct who, is_account from plays where started_at > now() - make_interval(days => least(greatest(p_days, 7), 365))),
  first_seen as (select who, min(started_at) as first_at from plays group by who)
  select count(*),
         count(*) filter (where win.is_account),
         count(*) filter (where not win.is_account),
         count(*) filter (where f.first_at > now() - make_interval(days => least(greatest(p_days, 7), 365))),
         count(*) filter (where f.first_at <= now() - make_interval(days => least(greatest(p_days, 7), 365)))
  from win join first_seen f using (who);
$$;
grant execute on function public.pro_stats_listeners(integer) to authenticated;

-- 3b. 10 pi gwo fanatik yo (kont sèlman; non ak foto piblik, pa janm imèl ni telefòn)
create function public.pro_top_fans(p_days integer default 90, p_limit integer default 10)
returns table (user_id uuid, display_name text, avatar_url text, plays bigint, last_at timestamptz)
language sql
stable
security definer set search_path = ''
as $$
  select pr.id, pr.display_name, pr.avatar_url, count(*), max(p.started_at)
  from public.song_plays p
  join public.profiles pr on pr.id = p.user_id and pr.archived_at is null
  where p.artist_id = public.require_pro_artist()
    and p.is_real
    and p.user_id is not null
    and p.user_id <> p.artist_id
    and p.started_at > now() - make_interval(days => least(greatest(p_days, 7), 365))
  group by pr.id, pr.display_name, pr.avatar_url
  order by count(*) desc, max(p.started_at) desc
  limit least(greatest(p_limit, 1), 20);
$$;
grant execute on function public.pro_top_fans(integer, integer) to authenticated;

-- 4. Pwogrè chak semenn: 7 dènye jou vs 7 jou anvan yo, pou chak chante
create function public.pro_weekly_progress()
returns table (song_id uuid, title text, this_week bigint, last_week bigint)
language sql
stable
security definer set search_path = ''
as $$
  select s.id, s.title,
         count(p.id) filter (where p.started_at > now() - interval '7 days'),
         count(p.id) filter (where p.started_at <= now() - interval '7 days' and p.started_at > now() - interval '14 days')
  from public.songs s
  left join public.song_plays p on p.song_id = s.id and p.is_real and p.started_at > now() - interval '14 days'
  where s.artist_id = public.require_pro_artist() and s.archived_at is null
  group by s.id, s.title
  order by 3 desc, 4 desc;
$$;
grant execute on function public.pro_weekly_progress() to authenticated;
