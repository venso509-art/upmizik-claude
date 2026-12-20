-- =====================================================================
-- TESTS: payouts phase 6 (payout day)
-- Run in the Supabase SQL Editor AFTER migration 20270101000035.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL PHASE 6 TESTS PASSED'.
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

create function pg_temp.mk_streams(p_song uuid, p_listener uuid, p_n integer, p_day date) returns void language plpgsql as $$
declare v_play uuid; v_artist uuid; i integer;
begin
  select artist_id into v_artist from public.songs where id = p_song;
  for i in 1..p_n loop
    insert into public.song_plays (song_id, artist_id, user_id, listened_ms) values (p_song, v_artist, p_listener, 31000) returning id into v_play;
    insert into public.valid_streams (play_id, song_id, artist_id, listener_id, day, rate_micro, status)
    values (v_play, p_song, v_artist, p_listener, p_day, 3200, 'valid');
  end loop;
end;
$$;

create function pg_temp.as_user(p_uid uuid, p_aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;

create function pg_temp.num(p jsonb, k text) returns bigint language sql as $$ select (p ->> k)::bigint $$;

-- what was already waiting before the test (real data): the test checks differences
create temp table base as select public.payout_day_summary_unchecked() as s;

create temp table fx as
select pg_temp.mk_user('p6-owner@test.local', true) as owner,
       pg_temp.mk_user('p6-a1@test.local', true)    as a1,
       pg_temp.mk_user('p6-a2@test.local', true)    as a2,
       pg_temp.mk_user('p6-fin@test.local')         as fin,
       pg_temp.mk_user('p6-adm@test.local')         as adm,
       pg_temp.mk_user('p6-fan@test.local')         as fan,
       (date_trunc('month', now() at time zone 'America/Port-au-Prince') - interval '1 month')::date as month_b;
alter table fx add column s1 uuid;
update fx set s1 = pg_temp.mk_song(owner, 'One');
update public.profiles set is_admin = true where id in (select fin from fx union all select adm from fx);
insert into public.admin_roles (user_id, role) select fin, 'finance_admin' from fx;
update public.payout_settings set monthly_stream_budget_micro = 100000000, payouts_paused = false, min_withdrawal_micro = 30000 where id;

-- ---------- 1. who can read the summary ----------
do $$
declare f record; v_ok boolean;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fan, 'aal1');
  v_ok := false;
  begin perform public.admin_payout_day_summary(); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'a listener cannot read the payout summary');
  perform pg_temp.as_user(f.adm, 'aal2');
  perform pg_temp.check(public.admin_payout_day_summary() ? 'approved_n', 'an admin reads the payout summary');
  perform pg_temp.check(not has_function_privilege('anon', 'public.admin_payout_day_summary()', 'execute'), 'anon cannot read the summary');
  perform pg_temp.check(not has_function_privilege('authenticated', 'public.payout_day_summary_unchecked()', 'execute'), 'nobody calls the unchecked summary');
  perform pg_temp.check(not has_function_privilege('authenticated', 'public.send_payout_day_reminder()', 'execute'), 'nobody sends the reminder by hand');
end $$;

-- ---------- 2. withdrawals waiting are counted ----------
insert into public.withdrawals (artist_id, amount_micro, method, phone, status)
select a1, 25000000, 'moncash'::public.donation_method, '50931112222', 'approved' from fx
union all select a2, 40000000, 'natcash'::public.donation_method, '50941112222', 'pending' from fx;

do $$
declare b jsonb; s jsonb;
begin
  select base.s into b from base;
  s := public.payout_day_summary_unchecked();
  perform pg_temp.check(pg_temp.num(s, 'approved_n') - pg_temp.num(b, 'approved_n') = 1, 'one more approved withdrawal');
  perform pg_temp.check(pg_temp.num(s, 'approved_micro') - pg_temp.num(b, 'approved_micro') = 25000000, 'approved total + $25');
  perform pg_temp.check(pg_temp.num(s, 'pending_n') - pg_temp.num(b, 'pending_n') = 1, 'one more pending withdrawal');
  perform pg_temp.check(pg_temp.num(s, 'pending_micro') - pg_temp.num(b, 'pending_micro') = 40000000, 'pending total + $40');
end $$;

-- ---------- 3. collaborators over the minimum are counted, the others not ----------
insert into public.song_splits (song_id, collaborator_name, collaborator_role, percentage, collaborator_phone, collaborator_method)
select s1, 'Beat P6', 'Beatmaker', 50, '50931113333', 'moncash'::public.donation_method from fx
union all select s1, 'Choriste P6', 'Vocals', 5, null, null::public.donation_method from fx;
select pg_temp.mk_streams(s1, fan, 20, month_b + 5) from fx;   -- 64000: Beat 32000, Choriste 3200
select public.post_stream_earnings();
do $$
declare f record;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fin, 'aal2');
  perform public.confirm_stream_close(f.month_b);
end $$;

do $$
declare b jsonb; s jsonb;
begin
  select base.s into b from base;
  s := public.payout_day_summary_unchecked();
  perform pg_temp.check(pg_temp.num(s, 'collaborators_n') - pg_temp.num(b, 'collaborators_n') = 1,
    'only Beat P6 counts (Choriste: below minimum, no phone) (got +' || (pg_temp.num(s, 'collaborators_n') - pg_temp.num(b, 'collaborators_n')) || ')');
  perform pg_temp.check(pg_temp.num(s, 'collaborators_micro') - pg_temp.num(b, 'collaborators_micro') = 32000,
    'collaborators total + 32000 (got +' || (pg_temp.num(s, 'collaborators_micro') - pg_temp.num(b, 'collaborators_micro')) || ')');
end $$;

-- ---------- 4. the reminder: once a month, from the 15th 08:00, to finance admins only ----------
delete from public.payout_day_reminders where month = date_trunc('month', now() at time zone 'America/Port-au-Prince')::date;
do $$
declare f record; v_after boolean; v_sent boolean; v_again boolean; n_fin int; n_adm int;
begin
  select * into f from fx;
  v_after := (now() at time zone 'America/Port-au-Prince') >= date_trunc('month', now() at time zone 'America/Port-au-Prince') + interval '14 days 8 hours';
  v_sent := public.send_payout_day_reminder();
  v_again := public.send_payout_day_reminder();
  select count(*) into n_fin from public.notifications where user_id = f.fin and title = 'Jou peman' and link = '/admin/finans';
  select count(*) into n_adm from public.notifications where user_id = f.adm and title = 'Jou peman';
  if v_after then
    perform pg_temp.check(v_sent, 'the reminder is sent after the 15th 08:00');
    perform pg_temp.check(not v_again, 'the second call this month sends nothing');
    perform pg_temp.check(n_fin = 1, 'the finance admin gets exactly one reminder (got ' || n_fin || ')');
    perform pg_temp.check(exists (select 1 from public.payout_day_reminders
      where month = date_trunc('month', now() at time zone 'America/Port-au-Prince')::date), 'the month is marked as reminded');
  else
    perform pg_temp.check(not v_sent and n_fin = 0, 'no reminder before the 15th 08:00');
  end if;
  perform pg_temp.check(n_adm = 0, 'a plain admin gets no payout reminder');
end $$;

-- ---------- 5. the job still runs with the reminder inside ----------
select public.run_stream_jobs();

select 'ALL PHASE 6 TESTS PASSED' as result;
rollback;
