-- =====================================================================
-- PAYOUTS PHASE 1: server-timed play tracking and valid streams
--
-- A "valid stream" is a play that:
--   * reached 30 s of listening, measured by the SERVER from heartbeats
--     (each heartbeat adds at most the real time since the previous one, capped);
--   * comes from a logged-in listener with a confirmed email;
--   * is not by a credited artist of the song (owner or featured) nor an admin;
--   * is within the 5-per-listener-per-song-per-day limit (Haiti day).
-- Valid streams of an artist without an active plan are stored as 'unpaid_plan'.
-- Suspicious streams are stored as 'under_review' with flags.
-- No money moves in this phase: the ledger comes in phase 2.
-- Rankings / levels (play_count, streams) are NOT changed.
-- =====================================================================

-- ---------- Settings (single row; edited by the finance admin in phase 5) ----------
create table if not exists public.payout_settings (
  id                        boolean primary key default true check (id),
  stream_min_seconds        integer not null default 30 check (stream_min_seconds between 5 and 600),
  streams_per_listener_day  integer not null default 5 check (streams_per_listener_day between 1 and 100),
  artist_tip_percent        integer not null default 85 check (artist_tip_percent between 0 and 100),
  min_withdrawal_micro      bigint  not null default 20000000 check (min_withdrawal_micro > 0),  -- USD 20
  monthly_stream_budget_micro bigint not null default 0 check (monthly_stream_budget_micro >= 0), -- 0 = not set yet
  payouts_paused            boolean not null default false,
  updated_at                timestamptz not null default now(),
  updated_by                uuid references public.profiles (id) on delete set null
);
insert into public.payout_settings (id) values (true) on conflict do nothing;
alter table public.payout_settings enable row level security;
drop policy if exists "Everyone reads payout settings" on public.payout_settings;
create policy "Everyone reads payout settings" on public.payout_settings for select to anon, authenticated using (true);

-- ---------- Rate history: a rate change is never retroactive ----------
create table if not exists public.stream_rates (
  id             bigint generated always as identity primary key,
  rate_micro     bigint not null check (rate_micro > 0),   -- micro-USD per valid stream (3200 = USD 3.20 / 1000)
  effective_from timestamptz not null default now(),
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now()
);
insert into public.stream_rates (rate_micro, effective_from)
select 3200, now() where not exists (select 1 from public.stream_rates);
alter table public.stream_rates enable row level security;
drop policy if exists "Everyone reads stream rates" on public.stream_rates;
create policy "Everyone reads stream rates" on public.stream_rates for select to anon, authenticated using (true);

create or replace function public.stream_rate_at(p_at timestamptz)
returns bigint
language sql
stable
security definer set search_path = ''
as $$
  select r.rate_micro from public.stream_rates r
  where r.effective_from <= p_at
  order by r.effective_from desc, r.id desc
  limit 1;
$$;

-- ---------- Raw plays: server-side listening time ----------
alter table public.song_plays
  add column if not exists device_id         uuid,
  add column if not exists listened_ms       integer not null default 0 check (listened_ms >= 0),
  add column if not exists heartbeats        integer not null default 0 check (heartbeats >= 0),
  add column if not exists last_heartbeat_at timestamptz,
  add column if not exists last_position_ms  integer,
  add column if not exists stream_status     text;   -- null until checked once 30 s are reached

create index if not exists song_plays_user_song_idx on public.song_plays (user_id, song_id, started_at) where user_id is not null;

-- ---------- Valid streams ----------
create table if not exists public.valid_streams (
  id           uuid primary key default gen_random_uuid(),
  play_id      uuid not null unique references public.song_plays (id) on delete cascade,
  song_id      uuid not null references public.songs (id) on delete cascade,
  artist_id    uuid not null references public.profiles (id) on delete cascade,
  listener_id  uuid not null references public.profiles (id) on delete cascade,
  day          date not null,                      -- Haiti day
  rate_micro   bigint not null check (rate_micro > 0),
  status       text not null check (status in ('valid', 'under_review', 'rejected', 'unpaid_plan')),
  flags        text[] not null default '{}',
  ip_hash      text,
  device_id    uuid,
  validated_at timestamptz not null default now(),
  reviewed_by  uuid references public.profiles (id) on delete set null,
  reviewed_at  timestamptz
);
create index if not exists valid_streams_listener_day_idx on public.valid_streams (listener_id, day);
create index if not exists valid_streams_song_day_idx     on public.valid_streams (song_id, day);
create index if not exists valid_streams_artist_day_idx   on public.valid_streams (artist_id, day);
create index if not exists valid_streams_ip_idx           on public.valid_streams (ip_hash, validated_at) where ip_hash is not null;
create index if not exists valid_streams_device_idx       on public.valid_streams (device_id, validated_at) where device_id is not null;
create index if not exists valid_streams_review_idx       on public.valid_streams (status) where status = 'under_review';
-- No policies: read only through functions (artists must never see listener ids)
alter table public.valid_streams enable row level security;

-- ---------- Rate limiting for the tracking endpoints ----------
create table if not exists public.tracking_hits (
  key    text not null,
  bucket timestamptz not null,
  hits   integer not null default 0,
  primary key (key, bucket)
);
alter table public.tracking_hits enable row level security;

create or replace function public.tracking_allowed(p_key text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
  v_bucket timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits   integer;
begin
  if p_key is null then
    return true;
  end if;
  insert into public.tracking_hits (key, bucket, hits) values (p_key, v_bucket, 1)
  on conflict (key, bucket) do update set hits = public.tracking_hits.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end;
$$;
revoke execute on function public.tracking_allowed(text, integer, integer) from public, anon, authenticated;

-- ---------- start_play: now also stores device + IP hash for everyone, rate-limited ----------
create or replace function public.start_play(p_song_id uuid, p_visitor uuid default null)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_id  uuid;
  v_uid uuid := auth.uid();
  v_ip  text := public.request_ip_hash();
begin
  -- At most 300 play starts per hour per account (or per IP for visitors)
  if not public.tracking_allowed('start:' || coalesce(v_uid::text, v_ip, 'unknown'), 300, 3600) then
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

-- ---------- Validation (internal): decides the fate of a play that reached the threshold ----------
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
  v_today    integer;
  v_status   text;
  v_flags    text[] := '{}';
  v_n        integer;
  v_sd       numeric;
  v_avg7     numeric;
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
  select streams_per_listener_day into v_limit from public.payout_settings where id;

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

  -- 2. Several accounts streaming this song from the same network in the last hour
  if p.ip_hash is not null then
    select count(distinct listener_id) into v_n from public.valid_streams
    where ip_hash = p.ip_hash and song_id = p.song_id and validated_at > v_now - interval '1 hour' and listener_id <> p.user_id;
    if v_n >= 2 then v_flags := v_flags || 'shared_ip'::text; end if;
  end if;

  -- 3. Burst from one network or device
  select count(*) into v_n from public.valid_streams
  where validated_at > v_now - interval '10 minutes'
    and ((p.ip_hash is not null and ip_hash = p.ip_hash) or (p.device_id is not null and device_id = p.device_id));
  if v_n >= 10 then v_flags := v_flags || 'burst'::text; end if;

  -- 4. Short loops: the same song started 6+ times in 30 minutes by this listener
  select count(*) into v_n from public.song_plays
  where user_id = p.user_id and song_id = p.song_id and started_at > v_now - interval '30 minutes';
  if v_n >= 6 then v_flags := v_flags || 'loop'::text; end if;

  -- 5. Bot-like timing: last 10 streams of the day spaced almost identically
  select count(x), stddev_samp(x) into v_n, v_sd from (
    select extract(epoch from validated_at - lag(validated_at) over (order by validated_at)) as x
    from (select validated_at from public.valid_streams
          where listener_id = p.user_id and day = v_day order by validated_at desc limit 10) t
  ) d;
  if v_n >= 9 and v_sd is not null and v_sd < 1.5 then v_flags := v_flags || 'bot_timing'::text; end if;

  -- 6. Sudden spike on the song: today > 10x the 7-day daily average, with at least 200 streams
  select count(*) into v_n from public.valid_streams where song_id = p.song_id and day = v_day and status <> 'rejected';
  select count(*)::numeric / 7 into v_avg7 from public.valid_streams
  where song_id = p.song_id and day between v_day - 7 and v_day - 1 and status <> 'rejected';
  if v_n >= 200 and v_n > 10 * v_avg7 then v_flags := v_flags || 'song_spike'::text; end if;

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

-- ---------- Heartbeat: called by the player about every 10 s while audio is playing ----------
-- Returns: 'ok' (keep sending), a final status (stop sending), or 'ignored'.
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
  -- At most 20 heartbeats per minute per account (or IP for visitors)
  if not public.tracking_allowed('beat:' || coalesce(v_uid::text, public.request_ip_hash(), 'unknown'), 20, 60) then
    return 'ignored';
  end if;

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

-- ---------- Daily aggregates per song (idempotent: recomputed from raw rows) ----------
create table if not exists public.stream_daily (
  song_id          uuid not null references public.songs (id) on delete cascade,
  day              date not null,
  artist_id        uuid not null references public.profiles (id) on delete cascade,
  plays            integer not null default 0,
  plays_30s        integer not null default 0,
  unique_listeners integer not null default 0,
  valid_streams    integer not null default 0,
  under_review     integer not null default 0,
  unpaid_plan      integer not null default 0,
  updated_at       timestamptz not null default now(),
  primary key (song_id, day)
);
create index if not exists stream_daily_artist_idx on public.stream_daily (artist_id, day);
alter table public.stream_daily enable row level security;
drop policy if exists "Artists read their own daily stats" on public.stream_daily;
create policy "Artists read their own daily stats" on public.stream_daily for select to authenticated
  using (artist_id = (select auth.uid()) or (select public.is_admin()));

create or replace function public.refresh_stream_daily(p_from date, p_to date)
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  v_rows integer;
begin
  if p_to < p_from or p_to - p_from > 62 then
    raise exception 'Invalid day range';
  end if;
  with pl as (
    select p.song_id, p.artist_id, (p.started_at at time zone 'America/Port-au-Prince')::date as day,
           count(*) as plays,
           count(*) filter (where p.listened_ms >= 30000) as plays_30s,
           count(distinct coalesce(p.user_id, p.visitor_id)) as listeners
    from public.song_plays p
    where p.started_at >= (p_from::timestamp at time zone 'America/Port-au-Prince')
      and p.started_at <  ((p_to + 1)::timestamp at time zone 'America/Port-au-Prince')
    group by 1, 2, 3
  ), vs as (
    select v.song_id, v.day,
           count(*) filter (where v.status = 'valid') as valid_n,
           count(*) filter (where v.status = 'under_review') as review_n,
           count(*) filter (where v.status = 'unpaid_plan') as unpaid_n
    from public.valid_streams v
    where v.day between p_from and p_to
    group by 1, 2
  )
  insert into public.stream_daily as d (song_id, day, artist_id, plays, plays_30s, unique_listeners, valid_streams, under_review, unpaid_plan, updated_at)
  select pl.song_id, pl.day, pl.artist_id, pl.plays, pl.plays_30s, pl.listeners,
         coalesce(vs.valid_n, 0), coalesce(vs.review_n, 0), coalesce(vs.unpaid_n, 0), now()
  from pl left join vs on vs.song_id = pl.song_id and vs.day = pl.day
  on conflict (song_id, day) do update set
    plays = excluded.plays, plays_30s = excluded.plays_30s, unique_listeners = excluded.unique_listeners,
    valid_streams = excluded.valid_streams, under_review = excluded.under_review, unpaid_plan = excluded.unpaid_plan,
    updated_at = now();
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;
revoke execute on function public.refresh_stream_daily(date, date) from public, anon, authenticated;

-- Job body: today + yesterday (Haiti), and old rate-limit buckets cleanup
create or replace function public.run_stream_jobs()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Port-au-Prince')::date;
begin
  perform public.refresh_stream_daily(v_today - 1, v_today);
  delete from public.tracking_hits where bucket < now() - interval '2 hours';
end;
$$;
revoke execute on function public.run_stream_jobs() from public, anon, authenticated;

-- Admin trigger (button / manual run) for any range
create or replace function public.admin_refresh_stream_daily(p_from date, p_to date)
returns integer
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return public.refresh_stream_daily(p_from, p_to);
end;
$$;
revoke execute on function public.admin_refresh_stream_daily(date, date) from public, anon;
grant execute on function public.admin_refresh_stream_daily(date, date) to authenticated;

-- Every 15 minutes, if pg_cron is enabled on this project
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- Same job name = the existing job is updated, not duplicated
    perform cron.schedule('upmizik-stream-jobs', '*/15 * * * *', 'select public.run_stream_jobs()');
  end if;
end;
$$;

-- Back-fill the last 30 days of play counts (valid streams start from today)
select public.refresh_stream_daily(((now() at time zone 'America/Port-au-Prince')::date - 30), (now() at time zone 'America/Port-au-Prince')::date);
