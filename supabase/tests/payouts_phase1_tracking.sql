-- =====================================================================
-- TESTS: payouts phase 1 (valid streams)
-- Run in the Supabase SQL Editor AFTER migration 20270101000026.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL PHASE 1 TESTS PASSED'.
-- Failure = an error whose message starts with 'TEST FAILED'.
-- =====================================================================
begin;

-- ---------- helpers ----------
create function pg_temp.check(p_ok boolean, p_name text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then
    raise exception 'TEST FAILED: %', p_name;
  end if;
end;
$$;

-- Create an auth user (the trigger creates the profile)
create function pg_temp.mk_user(p_email text, p_confirmed boolean default true, p_artist boolean default false) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email,
          case when p_confirmed then now() end,
          jsonb_build_object('display_name', split_part(p_email, '@', 1), 'role', case when p_artist then 'artist' else 'listener' end),
          now(), now());
  if p_artist then
    update public.profiles set status = 'approved', plan_until = now() + interval '30 days' where id = v;
  end if;
  return v;
end;
$$;

-- Act as a user (null = visitor), from an IP
create function pg_temp.as_user(p_uid uuid, p_ip text default '10.0.0.1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when p_uid is null then '{"role":"anon"}' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
  perform set_config('request.headers', json_build_object('x-forwarded-for', p_ip)::text, true);
end;
$$;

-- Simulate p_seconds of real time passing, then send a heartbeat
create function pg_temp.beat(p_play uuid, p_seconds integer) returns text language plpgsql as $$
begin
  update public.song_plays
  set started_at = started_at - make_interval(secs => p_seconds),
      last_heartbeat_at = last_heartbeat_at - make_interval(secs => p_seconds)
  where id = p_play;
  return public.play_heartbeat(p_play, 0);
end;
$$;

-- Start a play and listen p_beats x 10 s; returns the last heartbeat answer
create function pg_temp.listen(p_song uuid, p_beats integer default 3, p_device uuid default null) returns text language plpgsql as $$
declare v_play uuid; v_res text; i integer;
begin
  delete from public.tracking_hits;   -- keep rate limits out of the way between scenarios
  v_play := public.start_play(p_song, coalesce(p_device, gen_random_uuid()));
  for i in 1..p_beats loop
    v_res := pg_temp.beat(v_play, 10);
  end loop;
  return v_res;
end;
$$;

create function pg_temp.mk_song(p_artist uuid, p_title text) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.songs (artist_id, title, audio_path) values (p_artist, p_title, p_artist || '/test.mp3') returning id into v;
  return v;
end;
$$;

-- ---------- fixtures ----------
create temp table fx as
select pg_temp.mk_user('t-artist@test.local', true, true)       as artist,
       pg_temp.mk_user('t-feat@test.local', true, true)         as feat,
       pg_temp.mk_user('t-noplan@test.local', true, true)       as noplan,
       pg_temp.mk_user('t-fan@test.local')                      as fan,
       pg_temp.mk_user('t-fan2@test.local')                     as fan2,
       pg_temp.mk_user('t-fan3@test.local')                     as fan3,
       pg_temp.mk_user('t-fan4@test.local')                     as fan4,
       pg_temp.mk_user('t-unconfirmed@test.local', false)       as unconfirmed;

alter table fx add column song uuid, add column song2 uuid, add column song_noplan uuid;
update fx set song = pg_temp.mk_song(artist, 'Test song'),
              song2 = pg_temp.mk_song(artist, 'Test song 2'),
              song_noplan = pg_temp.mk_song(noplan, 'No plan song');
insert into public.song_artists (song_id, artist_id) select song, feat from fx;
update public.profiles set plan_until = now() - interval '1 day' where id = (select noplan from fx);

-- ---------- 1. 29 s is not a stream, 30 s is ----------
do $$
declare f record; v_play uuid; r text;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fan);
  v_play := public.start_play(f.song, gen_random_uuid());
  r := pg_temp.beat(v_play, 10);
  r := pg_temp.beat(v_play, 10);
  r := pg_temp.beat(v_play, 9);
  perform pg_temp.check(r = 'ok', '29 s must not be a valid stream (got ' || r || ')');
  perform pg_temp.check((select listened_ms from public.song_plays where id = v_play) = 29000, '29 s must be stored as 29000 ms');
  r := pg_temp.beat(v_play, 1);
  perform pg_temp.check(r = 'ok', 'a heartbeat 1 s after the previous one adds nothing');
  r := pg_temp.beat(v_play, 5);
  perform pg_temp.check(r = 'valid', '29 s + 6 s must be a valid stream (got ' || r || ')');
  perform pg_temp.check((select count(*) from public.valid_streams where play_id = v_play and status = 'valid' and rate_micro = 3200) = 1,
    'one valid stream row at 3200 micro-USD');
  -- idempotent: more heartbeats on the same play never create a second stream
  r := pg_temp.beat(v_play, 10);
  perform pg_temp.check((select count(*) from public.valid_streams where play_id = v_play) = 1, 'a play gives at most one stream');
end $$;

-- ---------- 2. forged long gap counts at most 12 s ----------
do $$
declare f record; v_play uuid; r text;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fan2);
  v_play := public.start_play(f.song2, gen_random_uuid());
  r := pg_temp.beat(v_play, 300);
  perform pg_temp.check((select listened_ms from public.song_plays where id = v_play) = 12000, 'a 5-minute gap counts 12 s only');
  r := pg_temp.beat(v_play, 300);
  perform pg_temp.check(r = 'ok', '24 s (2 capped beats) is not yet a stream');
end $$;

-- ---------- 3. the 6th stream of the day is not counted ----------
do $$
declare f record; r text; i integer;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fan3);
  for i in 1..5 loop
    r := pg_temp.listen(f.song);
    perform pg_temp.check(r = 'valid', 'stream ' || i || ' of the day must be valid (got ' || r || ')');
  end loop;
  r := pg_temp.listen(f.song);
  perform pg_temp.check(r = 'daily_limit', 'the 6th stream of the day must hit the daily limit (got ' || r || ')');
  perform pg_temp.check((select count(*) from public.valid_streams where listener_id = f.fan3 and song_id = f.song) = 5, 'exactly 5 rows');
  -- another song is a separate limit
  r := pg_temp.listen(f.song2);
  perform pg_temp.check(r = 'under_review' or r = 'valid', 'a different song still counts (got ' || r || ')');
end $$;

-- ---------- 4. own track, featured artist, admin, visitor, unconfirmed email ----------
do $$
declare f record; r text;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.artist);
  r := pg_temp.listen(f.song);
  perform pg_temp.check(r = 'own_track', 'the artist playing their own track earns nothing (got ' || r || ')');

  perform pg_temp.as_user(f.feat);
  r := pg_temp.listen(f.song);
  perform pg_temp.check(r = 'own_track', 'a featured artist playing the track earns nothing (got ' || r || ')');

  perform pg_temp.as_user(null);
  r := pg_temp.listen(f.song);
  perform pg_temp.check(r = 'visitor', 'a visitor never creates a paid stream (got ' || r || ')');

  perform pg_temp.as_user(f.unconfirmed);
  r := pg_temp.listen(f.song);
  perform pg_temp.check(r = 'unconfirmed_email', 'an unconfirmed email never creates a paid stream (got ' || r || ')');

  update public.profiles set is_admin = true where id = f.fan4;
  perform pg_temp.as_user(f.fan4);
  r := pg_temp.listen(f.song);
  perform pg_temp.check(r = 'admin', 'an admin never creates a paid stream (got ' || r || ')');
  update public.profiles set is_admin = false where id = f.fan4;
end $$;

-- ---------- 5. artist without an active plan ----------
do $$
declare f record; r text;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fan, '10.0.0.50');
  r := pg_temp.listen(f.song_noplan);
  perform pg_temp.check(r = 'unpaid_plan', 'a stream on an artist without a plan is unpaid (got ' || r || ')');
end $$;

-- ---------- 6. heartbeats from another account are ignored ----------
do $$
declare f record; v_play uuid; r text;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fan, '10.0.0.60');
  v_play := public.start_play(f.song2, gen_random_uuid());
  perform pg_temp.as_user(f.fan2, '10.0.0.60');
  r := pg_temp.beat(v_play, 10);
  perform pg_temp.check(r = 'ignored', 'another account cannot heartbeat my play');
end $$;

-- ---------- 7. rate change is not retroactive ----------
do $$
declare f record; r text; v_old bigint;
begin
  select * into f from fx;
  select rate_micro into v_old from public.valid_streams where listener_id = f.fan and song_id = f.song limit 1;
  insert into public.stream_rates (rate_micro, effective_from) values (4000, now());
  insert into public.stream_rates (rate_micro, effective_from) values (9999, now() + interval '1 day');
  perform pg_temp.as_user(f.fan4, '10.0.0.70');
  r := pg_temp.listen(f.song2);
  perform pg_temp.check((select rate_micro from public.valid_streams where listener_id = f.fan4 and song_id = f.song2) = 4000,
    'a new stream uses the new rate, and a future rate is not used yet');
  perform pg_temp.check((select rate_micro from public.valid_streams where listener_id = f.fan and song_id = f.song limit 1) = v_old,
    'an older stream keeps its rate');
end $$;

-- ---------- 8. anti-fraud: shared carrier IP ----------
-- 5 real fans behind one carrier IP are fine; the 6th account on the same IP + song in 1 hour is flagged
do $$
declare f record; r text; u uuid; s uuid; i integer;
begin
  select * into f from fx;
  s := pg_temp.mk_song(f.artist, 'IP test song');
  for i in 1..5 loop
    u := pg_temp.mk_user('t-ip-' || i || '@test.local');
    perform pg_temp.as_user(u, '10.9.9.9'); r := pg_temp.listen(s);
    perform pg_temp.check(r = 'valid', 'account ' || i || ' on a shared carrier IP is fine (got ' || r || ')');
  end loop;
  u := pg_temp.mk_user('t-ip-6@test.local');
  perform pg_temp.as_user(u, '10.9.9.9'); r := pg_temp.listen(s);
  perform pg_temp.check(r = 'under_review', 'the 6th account on the same IP and song is flagged (got ' || r || ')');
  perform pg_temp.check((select 'shared_ip' = any (flags) from public.valid_streams where listener_id = u and song_id = s), 'flag is shared_ip');
end $$;

-- ---------- 8b. repeat-one of full plays is not a loop; abandoned restarts are ----------
do $$
declare f record; r text; u uuid; s uuid; i integer; v_play uuid;
begin
  select * into f from fx;
  s := pg_temp.mk_song(f.artist, 'Loop test song');
  u := pg_temp.mk_user('t-loop@test.local');
  perform pg_temp.as_user(u, '10.8.8.8');
  for i in 1..5 loop
    r := pg_temp.listen(s);
    perform pg_temp.check(r = 'valid', 'full play ' || i || ' on repeat is valid (got ' || r || ')');
  end loop;
  u := pg_temp.mk_user('t-loop2@test.local');
  perform pg_temp.as_user(u, '10.8.8.9');
  for i in 1..5 loop
    v_play := public.start_play(s, gen_random_uuid());
    r := pg_temp.beat(v_play, 10);   -- abandoned after 10 s
  end loop;
  r := pg_temp.listen(s);
  perform pg_temp.check(r = 'under_review', 'a stream after 5 abandoned restarts is flagged (got ' || r || ')');
  perform pg_temp.check((select 'loop' = any (flags) from public.valid_streams where listener_id = u and song_id = s), 'flag is loop');
end $$;

-- ---------- 8c. rate limit answers 'throttled' (temporary), not a final status ----------
do $$
declare f record; r text; v_play uuid; i integer;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fan2, '10.7.7.7');
  delete from public.tracking_hits;
  v_play := public.start_play(f.song, gen_random_uuid());
  for i in 1..21 loop
    r := public.play_heartbeat(v_play, 0);
  end loop;
  perform pg_temp.check(r = 'throttled', 'the 21st heartbeat in a minute is throttled (got ' || r || ')');
end $$;

-- ---------- 9. daily aggregate is idempotent ----------
do $$
declare v1 integer; v2 integer; d date := (now() at time zone 'America/Port-au-Prince')::date; f record;
begin
  select * into f from fx;
  perform public.refresh_stream_daily(d, d);
  select valid_streams into v1 from public.stream_daily where song_id = f.song and day = d;
  perform public.refresh_stream_daily(d, d);
  select valid_streams into v2 from public.stream_daily where song_id = f.song and day = d;
  perform pg_temp.check(v1 = v2 and v1 = (select count(*) from public.valid_streams where song_id = f.song and day = d and status = 'valid'),
    'running the aggregate twice gives the same numbers');
end $$;

rollback;

select 'ALL PHASE 1 TESTS PASSED' as result;
