-- =====================================================================
-- TÈS: migration 20270101000048 (ekout reyèl selon nòm yo)
-- Kouri l nan SQL Editor APRE migration nan. Tout bagay anile (rollback).
-- Siksè = dènye rezilta a di 'ALL REAL LISTEN TESTS PASSED'.
-- =====================================================================
begin;

create function pg_temp.check(p_ok boolean, p_name text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then
    raise exception 'TEST FAILED: %', p_name;
  end if;
end;
$$;

create function pg_temp.lc(p_song uuid) returns bigint language sql as $$
  select listen_count from public.songs where id = p_song;
$$;

do $$
declare
  v_artist   uuid := gen_random_uuid();
  v_listener uuid := gen_random_uuid();
  v_song     uuid := gen_random_uuid();
  v_device   uuid := gen_random_uuid();
  v_play     uuid;
  v_before   bigint;
  i          integer;
  r          record;
begin
  -- 1. Istorik la: chak chante = kantite ekout ki konte
  perform pg_temp.check(not exists (
    select 1 from public.songs s
    where s.listen_count <> (select count(*) from public.song_plays p where p.song_id = s.id and p.listen_counted)
  ), '1: listen_count = ekout ki konte yo');
  perform pg_temp.check(not exists (
    select 1 from public.song_plays where listen_counted and not is_real
  ), '1b: okenn ekout kout (< 5 s) pa konte');

  -- Yon atis, yon koutè (Google), yon chante
  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_artist, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tes-real-a@example.com', now(),
          '{"provider":"email","providers":["email"]}', '{"display_name":"Tes Real A","role":"artist"}', now(), now()),
         (v_listener, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tes-real-l@example.com', now(),
          '{"provider":"google","providers":["google"]}', '{"display_name":"Tes Real L"}', now(), now());
  update public.profiles set status = 'approved', plan_until = now() + interval '30 days' where id = v_artist;
  insert into public.songs (id, artist_id, title, audio_path) values (v_song, v_artist, 'Tes', v_artist::text || '/tes.mp3');

  -- 2. Peze "play" sèlman (pa rive 5 s) → pa konte
  insert into public.song_plays (song_id, artist_id, user_id) values (v_song, v_artist, v_listener);
  perform pg_temp.check(pg_temp.lc(v_song) = 0, '2: play san 5 s pa konte');

  -- 3. Koute 5 s → +1
  insert into public.song_plays (song_id, artist_id, user_id) values (v_song, v_artist, v_listener) returning id into v_play;
  update public.song_plays set is_real = true where id = v_play;
  perform pg_temp.check(pg_temp.lc(v_song) = 1, '3: ekout 5 s → +1');

  -- 3b. Menm ekout la ankò → pa konte 2 fwa
  update public.song_plays set is_real = false where id = v_play;
  update public.song_plays set is_real = true where id = v_play;
  perform pg_temp.check(pg_temp.lc(v_song) = 1, '3b: menm ekout la pa konte 2 fwa');

  -- 4. Atis la ki koute pwòp chante l → pa konte
  insert into public.song_plays (song_id, artist_id, user_id) values (v_song, v_artist, v_artist) returning id into v_play;
  update public.song_plays set is_real = true where id = v_play;
  perform pg_temp.check(pg_temp.lc(v_song) = 1, '4: atis la pa konte pou pwòp chante l');

  -- 5. Menm koutè a 10 fwa jodi a → maks 5
  for i in 1..10 loop
    insert into public.song_plays (song_id, artist_id, user_id) values (v_song, v_artist, v_listener) returning id into v_play;
    update public.song_plays set is_real = true where id = v_play;
  end loop;
  perform pg_temp.check(pg_temp.lc(v_song) = 5, '5: maks 5 ekout pa moun pa chante pa jou');

  -- 6. Yon vizitè (aparèy) → +1
  insert into public.song_plays (song_id, artist_id, visitor_id, device_id, ip_hash)
  values (v_song, v_artist, v_device, v_device, 'tes-ip') returning id into v_play;
  update public.song_plays set is_real = true where id = v_play;
  perform pg_temp.check(pg_temp.lc(v_song) = 6, '6: vizitè 5 s → +1');

  -- 7. Dashboard: 3 nivo pou atis la
  perform set_config('request.jwt.claims', json_build_object('sub', v_artist, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select * into r from public.my_song_listen_levels() where song_id = v_song;
  perform pg_temp.check(r.real_listens = 6, '7a: dashboard ekout reyèl = 6');
  perform pg_temp.check(r.short_listens = 1, '7b: dashboard ekout kout = 1');
  perform pg_temp.check(r.streams = 0, '7c: dashboard streams = 0');

  -- 8. Yon lòt moun pa wè nivo chante atis la
  perform set_config('request.jwt.claims', json_build_object('sub', v_listener, 'role', 'authenticated')::text, true);
  perform pg_temp.check(not exists (select 1 from public.my_song_listen_levels() where song_id = v_song), '8: lòt moun pa wè nivo yo');

  -- 9. Atis la toujou pa ka chanje kontè a li menm
  perform set_config('request.jwt.claims', json_build_object('sub', v_artist, 'role', 'authenticated')::text, true);
  begin
    update public.songs set listen_count = 999 where id = v_song;
    raise exception 'TEST FAILED: 9: atis la te ka chanje listen_count';
  exception when insufficient_privilege then null;
  end;
  reset role;
end;
$$;

select 'ALL REAL LISTEN TESTS PASSED' as rezilta;
rollback;
