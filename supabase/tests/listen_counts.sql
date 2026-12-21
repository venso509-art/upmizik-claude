-- =====================================================================
-- TESTS: listen counts (ekout / stream) and the per-song breakdown
-- Run in the Supabase SQL Editor AFTER migration 20270101000040.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL LISTEN TESTS PASSED'.
-- Failure = an error whose message starts with 'TEST FAILED'.
-- =====================================================================
begin;

create function pg_temp.check(p_ok boolean, p_name text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then
    raise exception 'TEST FAILED: %', p_name;
  end if;
end;
$$;

create function pg_temp.mk_user(p_email text, p_artist boolean default false) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email, now(),
          jsonb_build_object('display_name', split_part(p_email, '@', 1), 'role', case when p_artist then 'artist' else 'listener' end),
          now(), now());
  if p_artist then
    update public.profiles set status = 'approved', plan_until = now() + interval '30 days' where id = v;
  end if;
  return v;
end;
$$;

create function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when p_uid is null then '{"role":"anon"}' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
end;
$$;

-- A play: who, how long (ms), which status, heartbeats
create function pg_temp.play(p_song uuid, p_user uuid, p_ms integer, p_status text, p_hb integer default 3) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.song_plays (song_id, artist_id, user_id, listened_ms, heartbeats, stream_status)
  select p_song, x.artist_id, p_user, p_ms, p_hb, p_status from public.songs x where x.id = p_song
  returning id into v;
  return v;
end;
$$;

create temp table fx as
select pg_temp.mk_user('lc-artist@test.local', true) as artist,
       pg_temp.mk_user('lc-other@test.local', true)  as other,
       pg_temp.mk_user('lc-fan@test.local')          as fan;
alter table fx add column song uuid;
insert into public.songs (artist_id, title, audio_path, duration_seconds)
select artist, 'Chif Klè', artist || '/test.mp3', 200 from fx;
update fx set song = (select s.id from public.songs s where s.artist_id = fx.artist and s.title = 'Chif Klè');
grant all on fx to authenticated, anon;

do $$
declare f record; r record; c record; v_play uuid; denied boolean;
begin
  select * into f from fx;

  -- 1 paid stream (with its valid_streams row), 2 visitors (1 reached 30 s), 1 short, 1 by the artist
  v_play := pg_temp.play(f.song, f.fan, 45000, 'valid');
  insert into public.valid_streams (play_id, song_id, artist_id, listener_id, day, rate_micro, status)
  values (v_play, f.song, f.artist, f.fan, current_date, 3200, 'valid');
  perform pg_temp.play(f.song, null, 40000, 'visitor');
  perform pg_temp.play(f.song, null, 6000, null);
  perform pg_temp.play(f.song, f.fan, 10000, null);
  perform pg_temp.play(f.song, f.artist, 60000, 'own_track');
  perform pg_temp.play(f.song, f.fan, 0, null, 0);   -- an old play, before server timing

  -- Public counts (as a visitor)
  perform pg_temp.as_user(null);
  set local role anon;
  select * into c from public.song_public_counts(array[f.song]);
  reset role;
  perform pg_temp.check(c.listens = 6, 'ekout counts every play (got ' || c.listens || ')');
  perform pg_temp.check(c.streams = 1, 'stream counts only the paid stream (got ' || c.streams || ')');

  -- Breakdown (as the artist)
  perform pg_temp.as_user(f.artist);
  set local role authenticated;
  select * into r from public.my_song_listen_breakdown(30) where song_id = f.song;
  reset role;
  perform pg_temp.check(r.listens = 6 and r.streams = 1, 'artist sees 6 listens and 1 stream');
  perform pg_temp.check(r.visitors = 2 and r.visitors_30s = 1, 'visitors: 2, of which 1 reached 30 s');
  perform pg_temp.check(r.short = 2, 'logged-in plays under 30 s: 2 (incl. the old play)');
  perform pg_temp.check(r.own = 1, 'the artist''s own play is apart');
  perform pg_temp.check(r.listens = r.streams + r.visitors + r.short + r.own + r.daily_limit + r.review + r.other,
                        'every play is in exactly one group');
  perform pg_temp.check(r.listened_seconds = 161, 'total time listened is 161 s (got ' || r.listened_seconds || ')');
  perform pg_temp.check(r.timed_listens = 5 and r.avg_seconds = 32, 'average over timed plays only is 32 s (got ' || r.avg_seconds || ')');

  -- Another artist sees none of it; a visitor cannot call it
  perform pg_temp.as_user(f.other);
  set local role authenticated;
  perform pg_temp.check(not exists (select 1 from public.my_song_listen_breakdown(30) where song_id = f.song),
                        'another artist does not see this song');
  reset role;

  perform pg_temp.as_user(null);
  set local role anon;
  begin
    perform public.my_song_listen_breakdown(30);
    denied := false;
  exception when insufficient_privilege then
    denied := true;
  end;
  reset role;
  perform pg_temp.check(denied, 'a visitor cannot read the breakdown');
end $$;

select 'ALL LISTEN TESTS PASSED' as result;
rollback;
