-- =====================================================================
-- TÈS: migration 20270101000049 (efase kont mwen)
-- Kouri l nan SQL Editor APRE migration nan. Tout bagay anile (rollback).
-- Siksè = dènye rezilta a di 'ALL DELETE ACCOUNT TESTS PASSED'.
-- =====================================================================
begin;

create function pg_temp.check(p_ok boolean, p_name text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then
    raise exception 'TEST FAILED: %', p_name;
  end if;
end;
$$;

create function pg_temp.mk_user(p_id uuid, p_role text, p_provider text) returns void language sql as $$
  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (p_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
          'tes-del-' || left(p_id::text, 8) || '@example.com', now(),
          jsonb_build_object('provider', p_provider, 'providers', jsonb_build_array(p_provider)),
          jsonb_build_object('display_name', 'Tes Del', 'role', p_role), now(), now());
$$;

create function pg_temp.as_user(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
$$;

do $$
declare
  v_artist   uuid := gen_random_uuid();
  v_listener uuid := gen_random_uuid();
  v_admin    uuid := gen_random_uuid();
  v_song     uuid := gen_random_uuid();
  v_res      jsonb;
  v_ok       boolean;
begin
  perform pg_temp.mk_user(v_artist, 'artist', 'email');
  perform pg_temp.mk_user(v_listener, 'listener', 'google');
  perform pg_temp.mk_user(v_admin, 'listener', 'google');
  update public.profiles set status = 'approved', plan_until = now() + interval '30 days', bio = 'Bio atis' where id = v_artist;
  update public.profiles set bio = 'Bio koutè' where id = v_listener;
  update public.profiles set is_admin = true where id = v_admin;
  insert into public.songs (id, artist_id, title, audio_path) values (v_song, v_artist, 'Tes', v_artist::text || '/tes.mp3');
  insert into public.song_likes (song_id, user_id) values (v_song, v_listener);
  insert into public.artist_follows (follower_id, artist_id) values (v_listener, v_artist);
  insert into public.song_plays (song_id, artist_id, user_id, is_real) values (v_song, v_artist, v_listener, true);

  -- 1. Vizitè (anon) pa ka rele fonksyon an
  set local role anon;
  v_ok := false;
  begin
    perform public.delete_my_account('EFASE');
  exception when insufficient_privilege then v_ok := true;
  end;
  perform pg_temp.check(v_ok, '1: anon pa ka efase');
  reset role;

  -- 2. San mo "EFASE" la → refize
  perform pg_temp.as_user(v_listener);
  set local role authenticated;
  v_res := public.delete_my_account('efase');
  reset role;
  perform pg_temp.check((v_res ->> 'ok')::boolean = false, '2: bezwen ekri EFASE');
  perform pg_temp.check((select bio from public.profiles where id = v_listener) = 'Bio koutè', '2b: anyen pa chanje');

  -- 3. Koutè a efase kont li
  set local role authenticated;
  v_res := public.delete_my_account('EFASE');
  reset role;
  perform pg_temp.check((v_res ->> 'ok')::boolean, '3: koutè efase: ' || coalesce(v_res ->> 'error', ''));
  perform pg_temp.check((select display_name = 'Kont efase' and bio is null and archived_at is not null
                         from public.profiles where id = v_listener), '3a: pwofil anonim');
  perform pg_temp.check(not exists (select 1 from public.song_likes where user_id = v_listener), '3b: like yo efase');
  perform pg_temp.check(not exists (select 1 from public.artist_follows where follower_id = v_listener), '3c: abònman yo efase');
  perform pg_temp.check((select email like 'efase-%@deleted.invalid' and banned_until > now() + interval '100 years'
                         from auth.users where id = v_listener), '3d: imèl retire, kont bloke');
  perform pg_temp.check(not exists (select 1 from auth.identities where user_id = v_listener), '3e: Google pa lye ankò');
  perform pg_temp.check(exists (select 1 from public.song_plays where user_id = v_listener), '3f: estatistik/lajan yo rete');
  perform pg_temp.check((select listen_count from public.songs where id = v_song) >= 0, '3g: chante atis la toujou la');

  -- 4. Atis la efase kont li → chante l achive
  perform pg_temp.as_user(v_artist);
  set local role authenticated;
  v_res := public.delete_my_account('EFASE');
  reset role;
  perform pg_temp.check((v_res ->> 'ok')::boolean, '4: atis efase: ' || coalesce(v_res ->> 'error', ''));
  perform pg_temp.check((select archived_at is not null from public.songs where id = v_song), '4a: chante atis la achive');
  perform pg_temp.check((select display_name = 'Kont efase' from public.profiles where id = v_artist), '4b: pwofil atis anonim');

  -- 5. Admin pa ka efase kont li isit la
  perform pg_temp.as_user(v_admin);
  set local role authenticated;
  v_res := public.delete_my_account('EFASE');
  reset role;
  perform pg_temp.check((v_res ->> 'ok')::boolean = false, '5: admin refize');
  perform pg_temp.check((select display_name from public.profiles where id = v_admin) <> 'Kont efase', '5b: admin pa chanje');
end;
$$;

select 'ALL DELETE ACCOUNT TESTS PASSED' as rezilta;
rollback;
