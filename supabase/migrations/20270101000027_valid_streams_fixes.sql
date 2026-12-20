-- =====================================================================
-- PAYOUTS PHASE 1, review fixes
--  * Rate limits: visitors keyed by their device id (many Haitian mobile users
--    share one carrier IP), heartbeats keyed by account or device, and a
--    temporary throttle answers 'throttled' (the player keeps going) instead
--    of the final 'ignored'.
--  * Fraud flags tuned for shared carrier IPs:
--      shared_ip  = 5+ OTHER accounts on the same IP + song in 1 hour
--      burst      = 10+ streams from the same DEVICE in 10 minutes
--      loop       = 5+ abandoned (< threshold) starts of the song in 30 minutes
--                   (repeat-one of full plays is not a loop)
--      song_spike = needs real history (20+ streams in the previous 7 days)
--  * stream_daily: one row per (song, day) even when the song's artist changed,
--    valid streams counted even if no play STARTED that day, and the "reached
--    threshold" count follows payout_settings.stream_min_seconds.
-- =====================================================================

create or replace function public.start_play(p_song_id uuid, p_visitor uuid default null)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_id  uuid;
  v_uid uuid := auth.uid();
  v_ip  text := public.request_ip_hash();
  v_key text := coalesce(v_uid::text, p_visitor::text, v_ip);
begin
  -- At most 300 play starts per hour per account (visitors: per device)
  if v_key is not null and not public.tracking_allowed('start:' || v_key, 300, 3600) then
    return null;
  end if;
  insert into public.song_plays (song_id, artist_id, user_id, visitor_id, device_id, ip_hash)
  select s.id, s.artist_id, v_uid,
         case when v_uid is null then p_visitor end,
         p_visitor,
         v_ip
  from public.songs s
  where s.id = p_song_id
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function public.start_play(uuid, uuid) to anon, authenticated;

create or replace function public.play_heartbeat(p_play_id uuid, p_position_ms integer default null)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  p        record;
  v_now    timestamptz := now();
  v_add    integer;
  v_min_ms integer;
  v_uid    uuid := auth.uid();
begin
  select * into p from public.song_plays where id = p_play_id for update;
  if not found or p.started_at < v_now - interval '6 hours' then
    return 'ignored';
  end if;
  -- Only the account that started the play (visitor plays: only anonymous callers)
  if p.user_id is distinct from v_uid then
    return 'ignored';
  end if;
  if p.stream_status is not null then
    return p.stream_status;
  end if;
  -- At most 20 heartbeats per minute per account (visitors: per device). Temporary: keep sending.
  if not public.tracking_allowed('beat:' || coalesce(v_uid::text, p.device_id::text, p.ip_hash, p_play_id::text), 20, 60) then
    return 'throttled';
  end if;
  -- Heartbeats closer than 5 s add nothing (stops spamming)
  if p.last_heartbeat_at is not null and v_now - p.last_heartbeat_at < interval '5 seconds' then
    return 'ok';
  end if;

  -- Real time since the previous heartbeat (or the start), capped at 12 s
  v_add := least(extract(epoch from (v_now - coalesce(p.last_heartbeat_at, p.started_at))) * 1000, 12000)::integer;

  update public.song_plays
  set listened_ms       = listened_ms + greatest(v_add, 0),
      heartbeats        = heartbeats + 1,
      last_heartbeat_at = v_now,
      last_position_ms  = case when p_position_ms between 0 and 86400000 then p_position_ms end
  where id = p_play_id
  returning listened_ms, heartbeats into p.listened_ms, p.heartbeats;

  select stream_min_seconds * 1000 into v_min_ms from public.payout_settings where id;
  if p.listened_ms >= coalesce(v_min_ms, 30000) and p.heartbeats >= 3 then
    return public.validate_stream(p_play_id);
  end if;
  return 'ok';
end;
$$;
revoke execute on function public.play_heartbeat(uuid, integer) from public;
grant execute on function public.play_heartbeat(uuid, integer) to anon, authenticated;

create or replace function public.validate_stream(p_play_id uuid)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  p          record;
  s          record;
  v_day      date;
  v_now      timestamptz := now();
  v_limit    integer;
  v_min_ms   integer;
  v_today    integer;
  v_status   text;
  v_flags    text[] := '{}';
  v_n        integer;
  v_sd       numeric;
  v_prev7    integer;
begin
  select * into p from public.song_plays where id = p_play_id;
  if not found then
    return 'missing';
  end if;
  if p.stream_status is not null then
    return p.stream_status;   -- idempotent
  end if;

  -- Not eligible to earn: still useful for stats
  if p.user_id is null then
    v_status := 'visitor';
  elsif not exists (select 1 from auth.users u where u.id = p.user_id and u.email_confirmed_at is not null) then
    v_status := 'unconfirmed_email';
  elsif exists (select 1 from public.songs x where x.id = p.song_id and x.artist_id = p.user_id)
     or exists (select 1 from public.song_artists a where a.song_id = p.song_id and a.artist_id = p.user_id) then
    v_status := 'own_track';
  elsif exists (select 1 from public.profiles a where a.id = p.user_id and a.is_admin) then
    v_status := 'admin';
  end if;
  if v_status is not null then
    update public.song_plays set stream_status = v_status where id = p_play_id;
    return v_status;
  end if;

  v_day := (v_now at time zone 'America/Port-au-Prince')::date;
  select streams_per_listener_day, stream_min_seconds * 1000 into v_limit, v_min_ms from public.payout_settings where id;

  -- Serialize per listener + song + day so two parallel heartbeats cannot both pass the limit
  perform pg_advisory_xact_lock(hashtextextended(p.user_id::text || ':' || p.song_id::text || ':' || v_day::text, 0));

  select count(*) into v_today from public.valid_streams
  where listener_id = p.user_id and song_id = p.song_id and day = v_day and status <> 'rejected';
  if v_today >= coalesce(v_limit, 5) then
    update public.song_plays set stream_status = 'daily_limit' where id = p_play_id;
    return 'daily_limit';
  end if;

  -- ----- Anti-fraud flags -----
  -- 1. Very heavy listener today (all songs)
  select count(*) into v_n from public.valid_streams where listener_id = p.user_id and day = v_day and status <> 'rejected';
  if v_n >= 40 then v_flags := v_flags || 'listener_volume'::text; end if;

  -- 2. Many accounts streaming this song from the same network in the last hour
  --    (threshold is high because Haitian carriers put many people behind one IP)
  if p.ip_hash is not null then
    select count(distinct listener_id) into v_n from public.valid_streams
    where ip_hash = p.ip_hash and song_id = p.song_id and validated_at > v_now - interval '1 hour' and listener_id <> p.user_id;
    if v_n >= 5 then v_flags := v_flags || 'shared_ip'::text; end if;
  end if;

  -- 3. Burst from one device (any account)
  if p.device_id is not null then
    select count(*) into v_n from public.valid_streams
    where device_id = p.device_id and validated_at > v_now - interval '10 minutes';
    if v_n >= 10 then v_flags := v_flags || 'burst'::text; end if;
  end if;

  -- 4. Short loops: 5+ starts of this song in 30 minutes abandoned before the threshold
  select count(*) into v_n from public.song_plays
  where user_id = p.user_id and song_id = p.song_id and id <> p_play_id
    and started_at > v_now - interval '30 minutes' and listened_ms < coalesce(v_min_ms, 30000);
  if v_n >= 5 then v_flags := v_flags || 'loop'::text; end if;

  -- 5. Bot-like timing: last 10 streams of the day spaced almost identically
  select count(x), stddev_samp(x) into v_n, v_sd from (
    select extract(epoch from validated_at - lag(validated_at) over (order by validated_at)) as x
    from (select validated_at from public.valid_streams
          where listener_id = p.user_id and day = v_day order by validated_at desc limit 10) t
  ) d;
  if v_n >= 9 and v_sd is not null and v_sd < 1.5 then v_flags := v_flags || 'bot_timing'::text; end if;

  -- 6. Sudden spike on a song WITH history: today > 10x its 7-day daily average
  select count(*) into v_n from public.valid_streams where song_id = p.song_id and day = v_day and status <> 'rejected';
  select count(*) into v_prev7 from public.valid_streams
  where song_id = p.song_id and day between v_day - 7 and v_day - 1 and status <> 'rejected';
  if v_prev7 >= 20 and v_n >= 200 and v_n * 7 > 10 * v_prev7 then v_flags := v_flags || 'song_spike'::text; end if;

  -- ----- Status -----
  select x.artist_id, (pr.role = 'artist' and pr.status = 'approved' and coalesce(pr.plan_until > v_now, false)) as plan_ok
  into s
  from public.songs x join public.profiles pr on pr.id = x.artist_id
  where x.id = p.song_id;

  v_status := case
    when array_length(v_flags, 1) > 0 then 'under_review'
    when not coalesce(s.plan_ok, false) then 'unpaid_plan'
    else 'valid'
  end;

  insert into public.valid_streams (play_id, song_id, artist_id, listener_id, day, rate_micro, status, flags, ip_hash, device_id, validated_at)
  values (p_play_id, p.song_id, s.artist_id, p.user_id, v_day, public.stream_rate_at(v_now), v_status, v_flags, p.ip_hash, p.device_id, v_now)
  on conflict (play_id) do nothing;

  update public.song_plays set stream_status = v_status where id = p_play_id;
  return v_status;
end;
$$;
revoke execute on function public.validate_stream(uuid) from public, anon, authenticated;

create or replace function public.refresh_stream_daily(p_from date, p_to date)
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  v_rows   integer;
  v_min_ms integer;
begin
  if p_to < p_from or p_to - p_from > 62 then
    raise exception 'Invalid day range';
  end if;
  select stream_min_seconds * 1000 into v_min_ms from public.payout_settings where id;
  with pl as (
    select p.song_id, (p.started_at at time zone 'America/Port-au-Prince')::date as day,
           count(*) as plays,
           count(*) filter (where p.listened_ms >= coalesce(v_min_ms, 30000)) as plays_30s,
           count(distinct coalesce(p.user_id, p.visitor_id)) as listeners
    from public.song_plays p
    where p.started_at >= (p_from::timestamp at time zone 'America/Port-au-Prince')
      and p.started_at <  ((p_to + 1)::timestamp at time zone 'America/Port-au-Prince')
    group by 1, 2
  ), vs as (
    select v.song_id, v.day,
           count(*) filter (where v.status = 'valid') as valid_n,
           count(*) filter (where v.status = 'under_review') as review_n,
           count(*) filter (where v.status = 'unpaid_plan') as unpaid_n
    from public.valid_streams v
    where v.day between p_from and p_to
    group by 1, 2
  ), k as (
    select coalesce(pl.song_id, vs.song_id) as song_id, coalesce(pl.day, vs.day) as day,
           coalesce(pl.plays, 0) as plays, coalesce(pl.plays_30s, 0) as plays_30s, coalesce(pl.listeners, 0) as listeners,
           coalesce(vs.valid_n, 0) as valid_n, coalesce(vs.review_n, 0) as review_n, coalesce(vs.unpaid_n, 0) as unpaid_n
    from pl full join vs on vs.song_id = pl.song_id and vs.day = pl.day
  )
  insert into public.stream_daily as d (song_id, day, artist_id, plays, plays_30s, unique_listeners, valid_streams, under_review, unpaid_plan, updated_at)
  select k.song_id, k.day, s.artist_id, k.plays, k.plays_30s, k.listeners, k.valid_n, k.review_n, k.unpaid_n, now()
  from k join public.songs s on s.id = k.song_id
  on conflict (song_id, day) do update set
    artist_id = excluded.artist_id,
    plays = excluded.plays, plays_30s = excluded.plays_30s, unique_listeners = excluded.unique_listeners,
    valid_streams = excluded.valid_streams, under_review = excluded.under_review, unpaid_plan = excluded.unpaid_plan,
    updated_at = now();
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke execute on function public.refresh_stream_daily(date, date) from public, anon, authenticated;
