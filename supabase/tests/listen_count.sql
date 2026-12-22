-- =====================================================================
-- TÈS: migration 20270101000047 (listen_count + gad kontè yo)
-- Kouri l nan SQL Editor APRE migration nan. Tout bagay anile (rollback).
-- Siksè = dènye rezilta a di 'ALL LISTEN COUNT TESTS PASSED'.
-- =====================================================================
begin;

create function pg_temp.check(p_ok boolean, p_name text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then
    raise exception 'TEST FAILED: %', p_name;
  end if;
end;
$$;

do $$
declare
  v_artist uuid := gen_random_uuid();
  v_song   uuid := gen_random_uuid();
  v_before bigint;
  v_ok     boolean;
begin
  -- Yon atis apwouve ak yon chante
  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_artist, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'tes-listen@example.com', now(),
          '{"provider":"email","providers":["email"]}', '{"display_name":"Tes Listen","role":"artist"}', now(), now());
  update public.profiles set status = 'approved', plan_until = now() + interval '30 days' where id = v_artist;
  insert into public.songs (id, artist_id, title, audio_path) values (v_song, v_artist, 'Tes', v_artist::text || '/tes.mp3');

  -- 1. Kolòn nan ranpli: listen_count = kantite song_plays pou tout chante yo
  perform pg_temp.check(not exists (
    select 1 from public.songs s
    where s.listen_count <> (select count(*) from public.song_plays p where p.song_id = s.id)
  ), '1: listen_count = kantite song_plays');

  -- 2. Yon nouvo koute → +1
  select listen_count into v_before from public.songs where id = v_song;
  insert into public.song_plays (song_id, artist_id) values (v_song, v_artist);
  perform pg_temp.check((select listen_count from public.songs where id = v_song) = v_before + 1, '2: nouvo koute → +1');

  -- 3. Atis la (UPDATE dirèk) pa ka chanje kontè yo, menm +1
  perform set_config('request.jwt.claims', json_build_object('sub', v_artist, 'role', 'authenticated')::text, true);
  set local role authenticated;

  v_ok := false;
  begin
    update public.songs set play_count = play_count + 1 where id = v_song;
  exception when others then v_ok := true;
  end;
  perform pg_temp.check(v_ok, '3a: atis pa ka fè play_count +1');

  v_ok := false;
  begin
    update public.songs set listen_count = listen_count + 1 where id = v_song;
  exception when others then v_ok := true;
  end;
  perform pg_temp.check(v_ok, '3b: atis pa ka fè listen_count +1');

  v_ok := false;
  begin
    update public.songs set streams = streams + 1 where id = v_song;
  exception when others then v_ok := true;
  end;
  perform pg_temp.check(v_ok, '3c: atis pa ka fè streams +1');

  v_ok := false;
  begin
    update public.songs set share_count = share_count + 1 where id = v_song;
  exception when others then v_ok := true;
  end;
  perform pg_temp.check(v_ok, '3d: atis pa ka fè share_count +1');

  -- 4. Atis la toujou ka chanje tit chante li
  update public.songs set title = 'Tes 2' where id = v_song;
  perform pg_temp.check((select title from public.songs where id = v_song) = 'Tes 2', '4: atis ka chanje tit la');

  reset role;
  perform set_config('request.jwt.claims', '', true);

  -- 5. song_public_counts montre listen_count
  perform pg_temp.check(
    (select listens from public.song_public_counts(array[v_song])) = (select listen_count from public.songs where id = v_song),
    '5: song_public_counts = listen_count');
end $$;

select 'ALL LISTEN COUNT TESTS PASSED' as rezilta;

rollback;
