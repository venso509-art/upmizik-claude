-- =====================================================================
-- EKOUT REYÈL (selon nòm yo)
-- Chif "ekout" piblik la (songs.listen_count) konte sèlman ekout ki:
--   1. dire omwen 5 segonn koute vre (is_real, sèvè a verifye tan an);
--   2. pa soti nan atis la li menm (ni yon atis ki sou chante a), ni nan yon admin;
--   3. pa depase 5 ekout pa moun, pa chante, pa jou (lè Ayiti);
--   4. pou vizitè ki pa konekte: maks 60 ekout pa rezo (IP) chak èdtan.
-- Anvan, chak fwa yon moun peze "play" te ajoute +1 (menm pou 1 segonn).
-- Dashboard atis la jwenn 3 nivo pou chak chante: reyèl, kout (< 5 s), streams (30 s+).
-- Istorik la rekalkile ak menm règ yo.
-- =====================================================================

alter table public.song_plays add column if not exists listen_counted boolean not null default false;
create index if not exists song_plays_listen_counted_idx
  on public.song_plays (song_id, started_at) where listen_counted;

-- Ansyen règ la (+1 pou chak "play") ale
drop trigger if exists song_plays_listen_count on public.song_plays;
drop function if exists public.song_plays_listen_count();

-- Kiyès k ap koute a (kont, oswa aparèy, oswa rezo pou vizitè)
create or replace function public.play_listener_key(p public.song_plays)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(p.user_id::text, 'd:' || p.device_id::text, 'v:' || p.visitor_id::text, 'ip:' || p.ip_hash);
$$;
revoke execute on function public.play_listener_key(public.song_plays) from public, anon, authenticated;

-- ---------- Nouvo règ la: lè yon ekout vin "reyèl" (5 s), nou tcheke kontwòl yo ----------
create or replace function public.song_plays_count_listen()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  v_key text := public.play_listener_key(new);
  v_day date := (new.started_at at time zone 'America/Port-au-Prince')::date;
  v_n   integer;
begin
  if not new.is_real or old.is_real or new.listen_counted or v_key is null then
    return null;
  end if;

  -- 2. Atis la (oswa yon atis ki sou chante a) ak admin yo pa konte
  if new.user_id is not null and (
       exists (select 1 from public.songs s where s.id = new.song_id and s.artist_id = new.user_id)
    or exists (select 1 from public.song_artists a where a.song_id = new.song_id and a.artist_id = new.user_id)
    or exists (select 1 from public.profiles pr where pr.id = new.user_id and pr.is_admin)
  ) then
    return null;
  end if;

  -- Yon sèl kalkil alafwa pou menm moun + chante + jou (de ekout paralèl pa ka depase limit lan)
  perform pg_advisory_xact_lock(hashtextextended('listen:' || v_key || ':' || new.song_id::text || ':' || v_day::text, 0));

  -- 3. Maks 5 pa moun, pa chante, pa jou
  select count(*) into v_n from public.song_plays p
  where p.song_id = new.song_id and p.listen_counted
    and public.play_listener_key(p) = v_key
    and p.started_at >= (v_day::timestamp at time zone 'America/Port-au-Prince')
    and p.started_at <  ((v_day + 1)::timestamp at time zone 'America/Port-au-Prince');
  if v_n >= 5 then
    return null;
  end if;

  -- 4. Vizitè: maks 60 pa rezo chak èdtan (tout chante)
  if new.user_id is null and new.ip_hash is not null then
    select count(*) into v_n from public.song_plays p
    where p.ip_hash = new.ip_hash and p.user_id is null and p.listen_counted
      and p.started_at > new.started_at - interval '1 hour';
    if v_n >= 60 then
      return null;
    end if;
  end if;

  update public.song_plays set listen_counted = true where id = new.id;
  update public.songs set listen_count = listen_count + 1 where id = new.song_id;
  return null;
end;
$$;
revoke execute on function public.song_plays_count_listen() from public, anon, authenticated;

drop trigger if exists song_plays_count_listen on public.song_plays;
create trigger song_plays_count_listen
  after update of is_real on public.song_plays
  for each row execute function public.song_plays_count_listen();

-- ---------- Istorik: rekalkile ak menm règ yo ----------
update public.song_plays set listen_counted = false where listen_counted;

with eligible as (
  select p.id, p.song_id, p.user_id, p.ip_hash, p.started_at,
         public.play_listener_key(p) as k,
         (p.started_at at time zone 'America/Port-au-Prince')::date as d
  from public.song_plays p
  join public.songs s on s.id = p.song_id
  where p.is_real
    and public.play_listener_key(p) is not null
    and (p.user_id is null or (
          p.user_id <> s.artist_id
      and not exists (select 1 from public.song_artists a where a.song_id = p.song_id and a.artist_id = p.user_id)
      and not exists (select 1 from public.profiles pr where pr.id = p.user_id and pr.is_admin)
    ))
), capped as (
  select id, user_id, ip_hash, started_at,
         row_number() over (partition by k, song_id, d order by started_at) as n_day
  from eligible
), visitor_ip as (
  select id, user_id, n_day,
         case when user_id is null and ip_hash is not null then
           count(*) over (partition by case when user_id is null then ip_hash end
                          order by started_at range between interval '1 hour' preceding and current row)
         else 0 end as n_ip_hour
  from capped
  where n_day <= 5
)
update public.song_plays p
set listen_counted = true
from visitor_ip v
where p.id = v.id and v.n_ip_hour <= 60;

update public.songs s
set listen_count = coalesce((select count(*) from public.song_plays p where p.song_id = s.id and p.listen_counted), 0);

-- ---------- Dashboard atis la: 3 nivo pou chak chante (pwòp chante l sèlman) ----------
create or replace function public.my_song_listen_levels()
returns table (song_id uuid, real_listens bigint, short_listens bigint, streams bigint)
language sql
stable
security definer set search_path = ''
as $$
  select s.id,
         s.listen_count,
         (select count(*) from public.song_plays p where p.song_id = s.id and not p.is_real),
         (select count(*) from public.valid_streams v where v.song_id = s.id and v.status in ('valid', 'unpaid_plan'))
  from public.songs s
  where s.artist_id = auth.uid();
$$;
revoke execute on function public.my_song_listen_levels() from public, anon;
grant execute on function public.my_song_listen_levels() to authenticated;

-- ---------- Graf "ekout chak jou" yo: menm règ ak chif piblik la ----------
create or replace function public.play_stats_daily(p_days integer, p_artist_id uuid default null)
returns table (day date, starts bigint, real_plays bigint, listeners bigint)
language sql
stable
security definer set search_path = ''
as $$
  with bounds as (
    select least(greatest(p_days, 1), 366) as n,
           (now() at time zone 'America/Port-au-Prince')::date as today
  ), days as (
    select generate_series(b.today - (b.n - 1), b.today, interval '1 day')::date as d
    from bounds b
  ), plays as (
    select (p.started_at at time zone 'America/Port-au-Prince')::date as d, p.listen_counted, coalesce(p.user_id, p.visitor_id) as who
    from public.song_plays p, bounds b
    where p.started_at > now() - make_interval(days => b.n + 1)
      and (p_artist_id is null or p.artist_id = p_artist_id)
  )
  select days.d,
         count(plays.d),
         count(plays.d) filter (where plays.listen_counted),
         count(distinct plays.who)
  from days
  left join plays on plays.d = days.d
  where public.can_see_stats(p_artist_id)
  group by days.d
  order by days.d;
$$;
