-- =====================================================================
-- TESTS: share videos phase 4 (only the song's artist can share)
-- Run in the Supabase SQL Editor AFTER migration 20270101000039.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL SHARE OWNER TESTS PASSED'.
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

create function pg_temp.as_user(p_uid uuid, p_ip text default '10.0.0.1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when p_uid is null then '{"role":"anon"}' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
  perform set_config('request.headers', json_build_object('x-forwarded-for', p_ip)::text, true);
end;
$$;

-- ---------- fixtures ----------
create temp table fx as
select pg_temp.mk_user('so-artist@test.local', true) as artist,
       pg_temp.mk_user('so-other@test.local', true)  as other,
       pg_temp.mk_user('so-fan@test.local')          as fan;
alter table fx add column song uuid;
insert into public.songs (artist_id, title, audio_path, duration_seconds)
select artist, 'Bèl Ti Chante', artist || '/test.mp3', 200 from fx;
update fx set song = (select s.id from public.songs s where s.artist_id = fx.artist and s.title = 'Bèl Ti Chante');
grant all on fx to authenticated, anon;

-- ---------- 1. who can request a clip ----------
do $$
declare f record; r jsonb; denied boolean;
begin
  select * into f from fx;
  delete from public.tracking_hits;

  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  r := public.request_share_asset(f.song, 'clip15');
  reset role;
  perform pg_temp.check(r ->> 'status' = 'forbidden', 'a listener cannot request a clip (got ' || (r ->> 'status') || ')');

  perform pg_temp.as_user(f.other);
  set local role authenticated;
  r := public.request_share_asset(f.song, 'clip15');
  reset role;
  perform pg_temp.check(r ->> 'status' = 'forbidden', 'another artist cannot request a clip');

  perform pg_temp.as_user(null);
  set local role anon;
  begin
    perform public.request_share_asset(f.song, 'clip15');
    denied := false;
  exception when insufficient_privilege then
    denied := true;
  end;
  reset role;
  perform pg_temp.check(denied, 'a visitor cannot call request_share_asset at all');

  perform pg_temp.as_user(f.artist);
  set local role authenticated;
  begin
    perform public.share_request_internal(f.song, 'clip15');
    denied := false;
  exception when insufficient_privilege then
    denied := true;
  end;
  perform pg_temp.check(denied, 'nobody can call the internal function directly');

  r := public.request_share_asset(f.song, 'clip15');
  reset role;
  perform pg_temp.check(r ->> 'status' = 'queued', 'the artist can request a clip (got ' || (r ->> 'status') || ')');
end $$;

-- ---------- 2. share settings ----------
do $$
declare f record; r jsonb; denied boolean;
begin
  select * into f from fx;

  perform pg_temp.as_user(f.artist);
  set local role authenticated;
  r := public.share_settings(f.song);
  perform pg_temp.check(r ->> 'slug' ~ '^[A-Za-z0-9]{7}$', 'the artist sees the short link slug');
  perform pg_temp.check((r ->> 'enabled')::boolean and r ->> 'highlight' is null, 'sharing is on with the default start');
  perform pg_temp.check((r ->> 'start15')::int = 30, 'default start is 0:30');

  r := public.set_share_settings(f.song, true, 95);
  perform pg_temp.check((r ->> 'highlight')::int = 95 and (r ->> 'start15')::int = 95, 'the artist picks 1:35 as the start');

  r := public.set_share_settings(f.song, true, 195);
  perform pg_temp.check((r ->> 'start15')::int = 185, 'a start near the end is moved back so the clip fits');

  begin
    perform public.set_share_settings(f.song, true, 500);
    denied := false;
  exception when others then
    denied := sqlerrm = 'bad highlight';
  end;
  perform pg_temp.check(denied, 'a start after the end of the song is refused');

  r := public.set_share_settings(f.song, false, null);
  perform pg_temp.check(not (r ->> 'enabled')::boolean and r ->> 'highlight' is null, 'the artist turns sharing off and resets the start');
  r := public.request_share_asset(f.song, 'clip15');
  perform pg_temp.check(r ->> 'status' = 'disabled', 'no clip when sharing is off');
  reset role;

  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  begin
    perform public.set_share_settings(f.song, true, 10);
    denied := false;
  exception when insufficient_privilege then
    denied := true;
  end;
  perform pg_temp.check(denied, 'a listener cannot change the settings');
  begin
    perform public.share_settings(f.song);
    denied := false;
  exception when insufficient_privilege then
    denied := true;
  end;
  perform pg_temp.check(denied, 'a listener cannot read the settings');
  reset role;

  perform pg_temp.check(not (select share_enabled from public.songs where id = f.song), 'the listener changed nothing');
end $$;

select 'ALL SHARE OWNER TESTS PASSED' as result;
rollback;
