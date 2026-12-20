-- =====================================================================
-- TESTS: payouts phase 3 (artist dashboard data)
-- Run in the Supabase SQL Editor AFTER migration 20270101000030.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL PHASE 3 TESTS PASSED'.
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

create function pg_temp.mk_song(p_artist uuid, p_title text) returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.songs (artist_id, title, audio_path) values (p_artist, p_title, p_artist || '/test.mp3') returning id into v;
  return v;
end;
$$;

-- n plays of p_ms each; the first p_valid of them become valid streams today (status p_status)
create function pg_temp.mk_plays(p_song uuid, p_listener uuid, p_n integer, p_valid integer, p_ms integer default 31000,
                                 p_status text default 'valid') returns void language plpgsql as $$
declare v_play uuid; v_artist uuid; i integer;
begin
  select artist_id into v_artist from public.songs where id = p_song;
  for i in 1..p_n loop
    insert into public.song_plays (song_id, artist_id, user_id, listened_ms)
    values (p_song, v_artist, p_listener, case when i <= p_valid then p_ms else 5000 end) returning id into v_play;
    if i <= p_valid then
      insert into public.valid_streams (play_id, song_id, artist_id, listener_id, day, rate_micro, status)
      values (v_play, p_song, v_artist, p_listener, (now() at time zone 'America/Port-au-Prince')::date, 3200, p_status);
    end if;
  end loop;
end;
$$;

create function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end;
$$;

create function pg_temp.dash(p_uid uuid) returns jsonb language plpgsql as $$
begin
  perform pg_temp.as_user(p_uid);
  return public.my_stream_dashboard(30);
end;
$$;

create function pg_temp.track(p_dash jsonb, p_song uuid) returns jsonb language sql as $$
  select t from jsonb_array_elements(p_dash -> 'tracks') t where t ->> 'song_id' = p_song::text;
$$;

create temp table fx as
select pg_temp.mk_user('d-owner@test.local', true) as owner,
       pg_temp.mk_user('d-feat@test.local', true)  as feat,
       pg_temp.mk_user('d-other@test.local', true) as other,
       pg_temp.mk_user('d-fan@test.local')         as fan,
       pg_temp.mk_user('d-fan2@test.local')        as fan2;
alter table fx add column solo uuid, add column duo uuid, add column trio uuid, add column theirs uuid;
update fx set solo = pg_temp.mk_song(owner, 'Solo'), duo = pg_temp.mk_song(owner, 'Duo'),
              trio = pg_temp.mk_song(owner, 'Trio'), theirs = pg_temp.mk_song(other, 'Theirs');
insert into public.song_artists (song_id, artist_id, split_percentage) select duo, feat, 50 from fx;
insert into public.song_artists (song_id, artist_id, split_percentage) select trio, feat, 33.33 from fx;
insert into public.song_splits (song_id, collaborator_name, collaborator_role, percentage) select trio, 'Beatmaker', 'Producer', 33.33 from fx;

-- ---------- 1. not logged in: refused ----------
do $$
declare v_ok boolean := false;
begin
  perform set_config('request.jwt.claims', '', true);
  begin
    perform public.my_stream_dashboard(30);
  exception when insufficient_privilege then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'anonymous call raises 42501');
  perform pg_temp.check(not has_function_privilege('anon', 'public.my_stream_dashboard(integer)', 'execute'), 'anon has no execute grant');
end $$;

-- ---------- 2. an artist with nothing yet: empty but well-formed ----------
do $$
declare f record; d jsonb;
begin
  select * into f from fx;
  d := pg_temp.dash(f.owner);
  perform pg_temp.check(jsonb_array_length(d -> 'tracks') = 3, 'the owner sees the 3 songs');
  perform pg_temp.check((d ->> 'month_streams_micro')::bigint = 0, 'no money yet');
  perform pg_temp.check(jsonb_array_length(d -> 'daily') = 30, 'the daily series always has 30 days');
  perform pg_temp.check(d -> 'history' = '[]'::jsonb, 'no history yet');
  perform pg_temp.check((d -> 'settings' ->> 'min_withdrawal_micro')::bigint = 20000000, 'minimum withdrawal is USD 20');
  perform pg_temp.check((d -> 'balance' ->> 'available_micro')::bigint = 0, 'available is 0');
end $$;

-- ---------- 3. live estimate before the job runs, same amount after (no double count) ----------
do $$
declare f record; d jsonb;
begin
  select * into f from fx;
  perform pg_temp.mk_plays(f.solo, f.fan, 3, 2);            -- 3 plays, 2 reached 30 s and are valid
  d := pg_temp.dash(f.owner);
  perform pg_temp.check((d ->> 'month_streams_micro')::bigint = 6400, 'unposted streams are estimated live (6400)');
  perform pg_temp.check((pg_temp.track(d, f.solo) ->> 'month_micro')::bigint = 6400, 'per-track estimate 6400');
  perform public.post_stream_earnings();
  d := pg_temp.dash(f.owner);
  perform pg_temp.check((d ->> 'month_streams_micro')::bigint = 6400, 'after posting: still 6400, not 12800');
  perform pg_temp.check((pg_temp.track(d, f.solo) ->> 'all_micro')::bigint = 6400, 'all-time 6400');
  perform pg_temp.check((d ->> 'month_valid')::int = 2, '2 valid streams this month');
end $$;

-- ---------- 4. per-track counters ----------
do $$
declare f record; t jsonb; d jsonb;
begin
  select * into f from fx;
  perform pg_temp.mk_plays(f.solo, f.fan2, 2, 1);
  d := pg_temp.dash(f.owner);
  t := pg_temp.track(d, f.solo);
  perform pg_temp.check((t ->> 'plays')::int = 5, 'solo has 5 plays (got ' || (t ->> 'plays') || ')');
  perform pg_temp.check((t ->> 'reached')::int = 3, '3 plays reached 30 s');
  perform pg_temp.check((t ->> 'valid')::int = 3, '3 valid streams');
  perform pg_temp.check((t ->> 'listeners')::int = 2, '2 unique listeners');
  perform pg_temp.check(jsonb_array_length(t -> 'daily') = 30, 'track series has 30 days');
  perform pg_temp.check((t -> 'daily' ->> 29)::int = 3, 'today (last point) shows 3 valid streams live');
  perform pg_temp.check((d -> 'daily' -> 29 ->> 'valid')::int = 3, 'global series: 3 today');
  perform pg_temp.check((d -> 'totals' ->> 'listeners')::int = 2, 'totals: 2 unique listeners');
end $$;

-- ---------- 5. featured artist sees their share only ----------
do $$
declare f record; d jsonb; t jsonb;
begin
  select * into f from fx;
  perform pg_temp.mk_plays(f.duo, f.fan, 1, 1);
  d := pg_temp.dash(f.feat);
  perform pg_temp.check(jsonb_array_length(d -> 'tracks') = 2, 'featured artist sees Duo and Trio only');
  t := pg_temp.track(d, f.duo);
  perform pg_temp.check((t ->> 'owner')::boolean = false and (t ->> 'my_pct')::numeric = 50, 'Duo: featuring at 50%');
  perform pg_temp.check((t ->> 'month_micro')::bigint = 1600, 'featured estimate before posting: 1600');
  perform public.post_stream_earnings();
  d := pg_temp.dash(f.feat);
  perform pg_temp.check((pg_temp.track(d, f.duo) ->> 'month_micro')::bigint = 1600, 'featured after posting: 1600');
  d := pg_temp.dash(f.owner);
  perform pg_temp.check((pg_temp.track(d, f.duo) ->> 'my_pct')::numeric = 50, 'owner share of Duo is 50%');
  perform pg_temp.check((pg_temp.track(d, f.trio) ->> 'my_pct')::numeric = 33.34, 'owner share of Trio is 33.34%');
end $$;

-- ---------- 6. under review is counted apart and earns nothing ----------
do $$
declare f record; d jsonb; v_before bigint;
begin
  select * into f from fx;
  v_before := (pg_temp.dash(f.owner) ->> 'month_streams_micro')::bigint;
  perform pg_temp.mk_plays(f.trio, f.fan, 1, 1, 31000, 'under_review');
  d := pg_temp.dash(f.owner);
  perform pg_temp.check((d -> 'totals' ->> 'under_review')::int = 1, 'one stream under review');
  perform pg_temp.check((pg_temp.track(d, f.trio) ->> 'valid')::int = 0, 'it is not a valid stream');
  perform pg_temp.check((d ->> 'month_streams_micro')::bigint = v_before, 'and earns nothing');
end $$;

-- ---------- 7. privacy: no other artist's songs, no listener ids ----------
do $$
declare f record; d jsonb;
begin
  select * into f from fx;
  perform pg_temp.mk_plays(f.theirs, f.fan, 2, 2);
  d := pg_temp.dash(f.owner);
  perform pg_temp.check(pg_temp.track(d, f.theirs) is null, 'another artist''s song is not listed');
  perform pg_temp.check(position(f.fan::text in d::text) = 0 and position(f.fan2::text in d::text) = 0, 'listener ids never appear');
  d := pg_temp.dash(f.fan);
  perform pg_temp.check(d -> 'tracks' = '[]'::jsonb, 'a listener has no tracks');
  perform pg_temp.check((d ->> 'month_streams_micro')::bigint = 0, 'a listener earns nothing');
end $$;

-- ---------- 8. history: this month with streams, other earnings and a paid withdrawal ----------
do $$
declare f record; d jsonb; h jsonb; v_payout uuid;
begin
  select * into f from fx;
  perform public.post_stream_earnings();
  insert into public.payouts (artist_id, method, phone, amount_htg, status)
  values (f.owner, 'moncash', '50912345678', 145, 'pending') returning id into v_payout;
  update public.payouts set status = 'paid', reference = 'TEST-REF', processed_at = now() where id = v_payout;
  d := pg_temp.dash(f.owner);
  perform pg_temp.check(jsonb_array_length(d -> 'history') = 1, 'one month of history');
  h := d -> 'history' -> 0;
  perform pg_temp.check((h ->> 'valid')::int = 4, 'history: 4 valid streams (3 Solo + 1 Duo) this month (got ' || (h ->> 'valid') || ')');
  perform pg_temp.check((h ->> 'streams_micro')::bigint = (d ->> 'month_streams_micro')::bigint, 'history streams = live month total once all is posted');
  perform pg_temp.check(jsonb_array_length(h -> 'payouts') = 1, 'one withdrawal listed');
  perform pg_temp.check((h -> 'payouts' -> 0 ->> 'micro')::bigint = 1000000, 'withdrawal shown as USD 1');
  perform pg_temp.check((h -> 'payouts' -> 0 ->> 'htg')::numeric = 145, 'withdrawal shows 145 HTG');
  perform pg_temp.check((d -> 'balance' ->> 'paid_out_micro')::bigint = 1000000, 'balance: paid out USD 1');
end $$;

-- ---------- 9. a payout set back from paid disappears from the history ----------
do $$
declare f record; d jsonb; v_payout uuid;
begin
  select * into f from fx;
  insert into public.payouts (artist_id, method, phone, amount_htg, status)
  values (f.owner, 'moncash', '50912345678', 290, 'pending') returning id into v_payout;
  update public.payouts set status = 'paid', reference = 'OOPS', processed_at = now() where id = v_payout;
  update public.payouts set status = 'rejected', admin_note = 'mistake' where id = v_payout;
  d := pg_temp.dash(f.owner);
  perform pg_temp.check(jsonb_array_length(d -> 'history' -> 0 -> 'payouts') = 1, 'the reversed payout is not listed (only the real one)');
  perform pg_temp.check((d -> 'balance' ->> 'paid_out_micro')::bigint = 1000000, 'paid out is still USD 1');
end $$;

rollback;

select 'ALL PHASE 3 TESTS PASSED' as result;
