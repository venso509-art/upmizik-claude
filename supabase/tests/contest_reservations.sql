-- =====================================================================
-- TESTS: Artist Contest reservations (migration 20270101000051)
-- Run in the Supabase SQL Editor AFTER the migration.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL RESERVATION TESTS PASSED'.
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
  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email, now(),
          case when p_artist then '{"provider":"email","providers":["email"]}'::jsonb else '{"provider":"google","providers":["google"]}'::jsonb end,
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

-- Fails = true when the statement raises
create function pg_temp.fails(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return true;
end;
$$;

-- ---------- fixtures ----------
-- Next contest = next month, so the reservation month is known
update public.settings set contest_start_month = (public.contest_current_month() + interval '1 month')::date where id;

create temp table fx as
select pg_temp.mk_user('cr-a@test.local', true)  as a,   -- artist, reserves a song
       pg_temp.mk_user('cr-b@test.local', true)  as b,   -- artist, reminder only
       pg_temp.mk_user('cr-d@test.local', true)  as d,   -- artist, song archived before launch
       pg_temp.mk_user('cr-p@test.local', true)  as p,   -- artist not approved yet
       pg_temp.mk_user('cr-l@test.local', false) as l,   -- listener
       null::uuid as a1, null::uuid as d1, public.contest_reserve_month() as m;
update public.profiles set status = 'pending' where id = (select p from fx);
insert into public.songs (artist_id, title, audio_path, duration_seconds)
select a, 'Chante A1', a || '/1.mp3', 200 from fx union all
select d, 'Chante D1', d || '/1.mp3', 200 from fx;
update fx set a1 = (select id from public.songs where artist_id = fx.a),
              d1 = (select id from public.songs where artist_id = fx.d);
grant select on fx to authenticated, anon;

select pg_temp.check((select m from fx) = public.contest_start_month(), 'reservation month = first contest month');

-- ---------- reserve ----------
do $$
declare f fx;
begin
  select * into f from fx;

  set local role anon;
  perform pg_temp.as_user(null);
  perform pg_temp.check(pg_temp.fails('select public.contest_reserve(null)'), 'anon cannot reserve');
  perform pg_temp.check((select artists from public.contest_reservation_counts()) = 0, 'anon can read counts');
  reset role;

  set local role authenticated;
  perform pg_temp.as_user(f.a);
  perform public.contest_reserve(f.a1);
  perform pg_temp.check((select song_title from public.my_contest_reservation()) = 'Chante A1', 'artist sees reserved song');
  perform pg_temp.check(pg_temp.fails(format('select public.contest_reserve(%L)', f.d1)), 'cannot reserve another artist''s song');
  perform pg_temp.check(pg_temp.fails(format('insert into public.contest_reservations (month, user_id) values (%L, %L)', f.m, f.a)), 'no direct insert');

  perform pg_temp.as_user(f.l);
  perform pg_temp.check(pg_temp.fails(format('select public.contest_reserve(%L)', f.a1)), 'listener cannot reserve with a song');
  perform public.contest_reserve(null);
  perform pg_temp.check((select count(*) from public.contest_reservations) = 1, 'listener sees only own row');

  perform pg_temp.as_user(f.b);
  perform public.contest_reserve(null);
  perform pg_temp.as_user(f.d);
  perform public.contest_reserve(f.d1);
  perform pg_temp.as_user(f.p);
  perform pg_temp.check(pg_temp.fails(format('select public.contest_reserve(%L)', f.a1)), 'pending artist cannot reserve with a song');
  perform public.contest_reserve(null);

  perform pg_temp.check((select artists from public.contest_reservation_counts()) = 4, 'counts: 4 artists');
  perform pg_temp.check((select others from public.contest_reservation_counts()) = 1, 'counts: 1 other');

  perform pg_temp.as_user(f.b);
  perform public.contest_unreserve();
  perform pg_temp.check((select artists from public.contest_reservation_counts()) = 3, 'unreserve removes the row');
  perform public.contest_reserve(null);

  perform pg_temp.check(pg_temp.fails('select * from public.admin_contest_reservations()'), 'admin list refused to non-admin');
  reset role;
end;
$$;

-- Song D1 goes to the archive before launch
update public.songs set archived_at = now() where id = (select d1 from fx);

-- ---------- reminder (12 h before) ----------
select pg_temp.check(public.contest_reservations_run(public.contest_month_start_at((select m from fx)) - interval '12 hours') = 5, 'reminders sent to 5 people');
select pg_temp.check(public.contest_reservations_run(public.contest_month_start_at((select m from fx)) - interval '11 hours') = 0, 'reminders sent once');
select pg_temp.check((select count(*) from public.notifications n, fx
                      where n.user_id in (fx.a, fx.b, fx.d, fx.p, fx.l) and n.title = 'Artist Contest la kòmanse demen') = 5, '5 reminder notifications');
select pg_temp.check((select body like '%« Chante A1 »%' from public.notifications n, fx
                      where n.user_id = fx.a and n.title = 'Artist Contest la kòmanse demen'), 'reminder names the song');

-- ---------- launch (5 min after midnight) ----------
select pg_temp.check(public.contest_reservations_run(public.contest_month_start_at((select m from fx)) + interval '5 minutes') = 5, 'launch handles 5 people');
select pg_temp.check(public.contest_reservations_run(public.contest_month_start_at((select m from fx)) + interval '15 minutes') = 0, 'launch runs once');

select pg_temp.check((select count(*) from public.artist_contest_entries e, fx
                      where e.artist_id = fx.a and e.song_id = fx.a1 and e.month = fx.m) = 1, 'artist A entered with the reserved song');
select pg_temp.check((select result from public.contest_reservations r, fx where r.user_id = fx.a) = 'entered', 'A result = entered');
select pg_temp.check((select result from public.contest_reservations r, fx where r.user_id = fx.d) = 'failed', 'D result = failed (archived song)');
select pg_temp.check(not exists (select 1 from public.artist_contest_entries e, fx where e.artist_id = fx.d), 'D not entered');
select pg_temp.check((select result from public.contest_reservations r, fx where r.user_id = fx.b) = 'reminded', 'B result = reminded');
select pg_temp.check((select result from public.contest_reservations r, fx where r.user_id = fx.p) = 'reminded', 'pending artist = reminded');
select pg_temp.check(not exists (select 1 from public.artist_contest_entries e, fx where e.artist_id in (fx.b, fx.p, fx.l)), 'nobody else entered');
select pg_temp.check((select count(*) from public.notifications n, fx
                      where n.user_id in (fx.a, fx.b, fx.d, fx.p, fx.l) and n.title = 'Artist Contest la lanse!') = 5, '5 launch notifications');
select pg_temp.check((select link from public.notifications n, fx
                      where n.user_id = fx.a and n.title = 'Artist Contest la lanse!') = '/artist-contest?atis=' || (select a from fx), 'A gets the share link');

-- ---------- functions closed to the public ----------
select pg_temp.check(not has_function_privilege('anon', 'public.contest_reservations_run(timestamptz)', 'execute'), 'run closed to anon');
select pg_temp.check(not has_function_privilege('authenticated', 'public.contest_reservations_run(timestamptz)', 'execute'), 'run closed to users');
select pg_temp.check(not has_function_privilege('authenticated', 'public.contest_enter_for(uuid, uuid, date)', 'execute'), 'enter_for closed to users');

select 'ALL RESERVATION TESTS PASSED' as result;
rollback;
