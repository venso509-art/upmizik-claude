-- =====================================================================
-- TESTS: share videos, short links and listener sources (phase 1)
-- Run in the Supabase SQL Editor AFTER migration 20270101000038.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL SHARE TESTS PASSED'.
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

-- Act as a user (null = visitor), from an IP
create function pg_temp.as_user(p_uid uuid, p_ip text default '10.0.0.1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when p_uid is null then '{"role":"anon"}' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
  perform set_config('request.headers', json_build_object('x-forwarded-for', p_ip)::text, true);
end;
$$;

create function pg_temp.mk_song(p_artist uuid, p_title text, p_duration integer default 200) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.songs (artist_id, title, audio_path, duration_seconds)
  values (p_artist, p_title, p_artist || '/test.mp3', p_duration) returning id into v;
  return v;
end;
$$;

-- ---------- fixtures ----------
create temp table fx as
select pg_temp.mk_user('sh-artist@test.local', true) as artist,
       pg_temp.mk_user('sh-other@test.local', true)  as other,
       pg_temp.mk_user('sh-fan@test.local')          as fan,
       pg_temp.mk_user('sh-worker@test.local')       as worker;
alter table fx add column song uuid, add column short uuid;
update fx set song = pg_temp.mk_song(artist, 'Lanmou Lakay – Konpa'), short = pg_temp.mk_song(artist, 'Ti Moso', 8);
insert into public.share_workers (user_id) select worker from fx;
grant all on fx to authenticated, anon;

-- ---------- 1. short link slug ----------
do $$
declare f record; v_slug text;
begin
  select * into f from fx;
  select share_slug into v_slug from public.songs where id = f.song;
  perform pg_temp.check(v_slug ~ '^[A-Za-z0-9]{7}$', 'a new song gets a 7-character slug (got ' || coalesce(v_slug, 'null') || ')');
  perform pg_temp.check(not exists (select 1 from public.songs where share_slug is null), 'every song has a slug');

  perform pg_temp.as_user(f.artist);
  set local role authenticated;
  update public.songs set share_slug = 'abcdefg', title = 'Lanmou Lakay – Konpa' where id = f.song;
  reset role;
  perform pg_temp.check((select share_slug from public.songs where id = f.song) = v_slug, 'the artist cannot change the slug');
end $$;

-- ---------- 2. clip start rule ----------
select pg_temp.check(public.share_clip_start(200, null, 15) = 30, 'default start is 0:30 for a long song');
select pg_temp.check(public.share_clip_start(40, null, 15) = 0, 'a song shorter than 0:30 + clip starts at 0');
select pg_temp.check(public.share_clip_start(8, null, 15) = 0, 'a song shorter than the clip starts at 0');
select pg_temp.check(public.share_clip_start(null, null, 30) = 0, 'unknown duration starts at 0');
select pg_temp.check(public.share_clip_start(200, 190, 15) = 185, 'a highlight too close to the end is moved back');
select pg_temp.check(public.share_clip_start(100, 20, 30) = 20, 'the artist highlight is used');
select pg_temp.check(public.share_clip_start(10, 5, 30) = 0, 'highlight on a song shorter than the clip = 0');

-- ---------- 3. sources ----------
select pg_temp.check(public.normalize_share_source(' TikTok ') = 'tiktok', 'source is trimmed and lowercased');
select pg_temp.check(public.normalize_share_source('evil<script>') = 'other', 'unknown source becomes other');
select pg_temp.check(public.normalize_share_source('') is null, 'empty source is null');

-- ---------- 4. requesting a clip ----------
do $$
declare f record; r1 jsonb; r2 jsonb; r jsonb;
begin
  select * into f from fx;
  delete from public.tracking_hits;
  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  r1 := public.request_share_asset(f.song, 'clip15');
  r2 := public.request_share_asset(f.song, 'clip15');
  r  := public.request_share_asset(f.song, 'clip99');
  reset role;
  perform pg_temp.check(r1 ->> 'status' = 'queued', 'first request is queued (got ' || (r1 ->> 'status') || ')');
  perform pg_temp.check(r2 ->> 'id' = r1 ->> 'id', 'a second request reuses the same job');
  perform pg_temp.check(r ->> 'status' = 'not_found', 'an unknown kind is refused');
  perform pg_temp.check((select start_seconds from public.share_assets where id = (r1 ->> 'id')::uuid) = 30, 'job starts at 0:30');

  -- short song: clip starts at 0
  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  r := public.request_share_asset(f.short, 'clip30');
  reset role;
  perform pg_temp.check((select start_seconds from public.share_assets where id = (r ->> 'id')::uuid) = 0, 'a short song clip starts at 0');

  -- the fan cannot read the queue directly
  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  perform pg_temp.check((select count(*) from public.share_assets) = 0, 'share_assets is not readable directly');
  reset role;
end $$;

-- ---------- 5. sharing off / archived ----------
do $$
declare f record; r jsonb;
begin
  select * into f from fx;
  update public.songs set share_enabled = false where id = f.song;
  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  r := public.request_share_asset(f.song, 'clip30');
  reset role;
  perform pg_temp.check(r ->> 'status' = 'disabled', 'sharing turned off by the artist = disabled');
  update public.songs set share_enabled = true, archived_at = now() where id = f.song;
  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  r := public.request_share_asset(f.song, 'clip30');
  reset role;
  perform pg_temp.check(r ->> 'status' = 'disabled', 'an archived song cannot be shared');
  update public.songs set archived_at = null where id = f.song;
end $$;

-- ---------- 6. worker ----------
do $$
declare f record; j jsonb; ok boolean; v_err text; r jsonb; v_id uuid;
begin
  select * into f from fx;
  -- now() is the same for the whole transaction: make the short song's job clearly newer
  update public.share_assets set created_at = created_at + interval '1 second' where song_id = f.short;

  -- a normal user cannot claim jobs
  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  begin
    perform public.claim_share_job();
    v_err := 'none';
  exception when insufficient_privilege then
    v_err := 'denied';
  end;
  reset role;
  perform pg_temp.check(v_err = 'denied', 'a normal user cannot claim jobs');

  -- the worker claims the oldest job (clip15 of the long song)
  perform pg_temp.as_user(f.worker);
  set local role authenticated;
  j := public.claim_share_job();
  reset role;
  perform pg_temp.check(j ->> 'song_id' = f.song::text and j ->> 'kind' = 'clip15', 'the worker claims the oldest job');
  perform pg_temp.check(j ->> 'title' = 'Lanmou Lakay – Konpa' and j ->> 'artist' = 'sh-artist', 'the job carries title and artist');
  v_id := (j ->> 'id')::uuid;

  -- bad path refused
  perform pg_temp.as_user(f.worker);
  set local role authenticated;
  begin
    perform public.finish_share_job(v_id, '../../etc/passwd', 10);
    v_err := 'none';
  exception when others then
    v_err := 'refused';
  end;
  ok := public.finish_share_job(v_id, f.song || '/' || (j ->> 'cache_key') || '.mp4', 123456);
  reset role;
  perform pg_temp.check(v_err = 'refused', 'a bad storage path is refused');
  perform pg_temp.check(ok, 'finish returns true');

  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  r := public.request_share_asset(f.song, 'clip15');
  reset role;
  perform pg_temp.check(r ->> 'status' = 'ready' and r ->> 'path' like f.song || '/%.mp4', 'a finished clip is served from the cache');

  -- failures: retried until 3 attempts, then failed
  perform pg_temp.as_user(f.worker);
  set local role authenticated;
  j := public.claim_share_job();
  perform public.fail_share_job((j ->> 'id')::uuid, 'ffmpeg exploded');
  j := public.claim_share_job();
  perform public.fail_share_job((j ->> 'id')::uuid, 'ffmpeg exploded');
  j := public.claim_share_job();
  perform public.fail_share_job((j ->> 'id')::uuid, 'ffmpeg exploded');
  reset role;
  perform pg_temp.check((select status from public.share_assets where id = (j ->> 'id')::uuid) = 'failed', 'after 3 failures the job is failed');
end $$;

-- ---------- 7. cache invalidation ----------
do $$
declare f record; r jsonb; v_old uuid; v_old_path text;
begin
  select * into f from fx;
  select id, path into v_old, v_old_path from public.share_assets where song_id = f.song and kind = 'clip15' and status = 'ready';

  update public.songs set title = 'Lanmou Lakay (Remix)' where id = f.song;
  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  r := public.request_share_asset(f.song, 'clip15');
  reset role;
  perform pg_temp.check(r ->> 'status' = 'queued' and (r ->> 'id')::uuid <> v_old, 'a new title makes a new clip');
  perform pg_temp.check((select status from public.share_assets where id = v_old) = 'stale', 'the old clip is marked stale');

  update public.songs set highlight_start_seconds = 60 where id = f.song;
  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  r := public.request_share_asset(f.song, 'clip15');
  reset role;
  perform pg_temp.check((select start_seconds from public.share_assets where id = (r ->> 'id')::uuid) = 60, 'a new highlight makes a new clip at 1:00');

  -- back to the old title and highlight: the old file is reused for free
  update public.songs set title = 'Lanmou Lakay – Konpa', highlight_start_seconds = null where id = f.song;
  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  r := public.request_share_asset(f.song, 'clip15');
  reset role;
  perform pg_temp.check(r ->> 'status' = 'ready' and r ->> 'path' = v_old_path, 'the old clip comes back when nothing differs any more');

  -- cleanup only lists stale clips older than 7 days
  update public.share_assets set finished_at = now() - interval '8 days' where song_id = f.song and status = 'stale';
  perform pg_temp.as_user(f.worker);
  set local role authenticated;
  perform pg_temp.check((select count(*) from public.share_cleanup_list(50)) >= 1, 'old stale clips are listed for cleanup');
  perform pg_temp.check(public.forget_share_asset((select id from public.share_cleanup_list(1) limit 1)), 'forget returns true');
  perform pg_temp.check(not public.forget_share_asset(v_old), 'a ready clip cannot be forgotten');
  reset role;
end $$;

-- ---------- 8. rate limit ----------
do $$
declare f record; r jsonb; i integer; v_song uuid; v_limited integer := 0;
begin
  select * into f from fx;
  delete from public.tracking_hits;
  delete from public.share_assets where status in ('queued', 'rendering');
  for i in 1..6 loop
    v_song := pg_temp.mk_song(f.other, 'Rate ' || i);
    perform pg_temp.as_user(f.fan);
    set local role authenticated;
    r := public.request_share_asset(v_song, 'clip15');
    if r ->> 'status' = 'rate_limited' then v_limited := v_limited + 1; end if;
    r := public.request_share_asset(v_song, 'clip30');
    if r ->> 'status' = 'rate_limited' then v_limited := v_limited + 1; end if;
    reset role;
  end loop;
  perform pg_temp.check(v_limited = 2, '10 new clips per hour per account, then rate_limited (limited ' || v_limited || ')');

  -- visitors: 3 per hour per IP
  delete from public.tracking_hits;
  v_limited := 0;
  for i in 1..4 loop
    v_song := pg_temp.mk_song(f.other, 'Visitor ' || i);
    perform pg_temp.as_user(null, '10.9.9.9');
    set local role anon;
    r := public.request_share_asset(v_song, 'clip15');
    if r ->> 'status' = 'rate_limited' then v_limited := v_limited + 1; end if;
    reset role;
  end loop;
  perform pg_temp.check(v_limited = 1, 'visitors get 3 new clips per hour per IP');
end $$;

-- ---------- 9. short link visits and play sources ----------
do $$
declare f record; v_slug text; v_play uuid; s record; n integer;
begin
  select * into f from fx;
  select share_slug into v_slug from public.songs where id = f.song;
  delete from public.tracking_hits;

  perform pg_temp.as_user(null);
  set local role anon;
  perform pg_temp.check(public.record_share_visit(v_slug, 'tiktok') = f.song, 'the slug leads to the song');
  perform public.record_share_visit(v_slug, 'TIKTOK');
  perform public.record_share_visit(v_slug, 'snapchat');
  perform public.record_share_visit(v_slug, null);
  perform pg_temp.check(public.record_share_visit('zzzzzzz', 'tiktok') is null, 'an unknown slug gives null');
  perform pg_temp.check(public.record_share_visit('../x', 'tiktok') is null, 'a malformed slug gives null');
  v_play := public.start_play(f.song, gen_random_uuid(), 'tiktok');
  perform public.start_play(f.song, gen_random_uuid(), 'bad source');
  perform public.start_play(f.song, gen_random_uuid());   -- old 2-argument call still works
  perform pg_temp.check((select count(*) from public.share_visits) = 0, 'share_visits is not readable directly');
  reset role;

  perform pg_temp.check((select source from public.song_plays where id = v_play) = 'tiktok', 'the play keeps its source');

  perform pg_temp.as_user(f.artist);
  set local role authenticated;
  select * into s from public.artist_share_sources(30) where source = 'tiktok';
  perform pg_temp.check(s.visits = 2 and s.plays = 1, 'artist sees 2 TikTok visits and 1 TikTok play (got ' || s.visits || '/' || s.plays || ')');
  select visits into n from public.artist_share_sources(30) where source = 'other';
  perform pg_temp.check(n = 1, 'unknown sources are grouped as other');
  select visits into n from public.artist_share_sources(30) where source = 'direct';
  perform pg_temp.check(n = 1, 'a link without a source counts as direct');
  reset role;

  perform pg_temp.as_user(f.other);
  set local role authenticated;
  perform pg_temp.check((select sum(visits) from public.artist_share_sources(30)) = 0, 'another artist sees none of it');
  reset role;
end $$;

select 'ALL SHARE TESTS PASSED' as result;
rollback;
