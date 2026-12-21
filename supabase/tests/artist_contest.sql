-- =====================================================================
-- TESTS: Artist Contest (migrations 20270101000042 and 043)
-- Run in the Supabase SQL Editor AFTER the migration.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL CONTEST TESTS PASSED'.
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

create function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    case when p_uid is null then '{"role":"anon"}' else json_build_object('sub', p_uid, 'role', 'authenticated')::text end, true);
  perform set_config('request.headers', '{"x-forwarded-for":"10.0.0.9"}', true);
end;
$$;

-- A contest donation as the current role (RLS applies). Returns the new id.
-- No RETURNING: donors cannot read the donations table (RETURNING would need a select policy).
create function pg_temp.give(p_artist uuid, p_entry uuid, p_usd numeric, p_donor uuid) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into public.donations (id, artist_id, amount_usd, exchange_rate, amount_htg, method, contact_type, contact_value,
                                proof_path, donor_id, contest_entry_id)
  values (v, p_artist, p_usd, 130, round(p_usd * 130, 2), 'moncash', 'whatsapp', '50938000000',
          'pending/test-' || v || '.jpg', p_donor, p_entry);
  return v;
end;
$$;

-- ---------- fixtures ----------
create temp table fx as
select pg_temp.mk_user('ac-a@test.local', true)  as a,    -- will reach $100+
       pg_temp.mk_user('ac-b@test.local', true)  as b,    -- will reach $50
       pg_temp.mk_user('ac-c@test.local', true)  as c,    -- under $50
       pg_temp.mk_user('ac-fan@test.local')      as fan,
       pg_temp.mk_user('ac-fan2@test.local')     as fan2;
alter table fx add column a1 uuid, add column a2 uuid, add column b1 uuid, add column c1 uuid,
               add column ea uuid, add column eb uuid, add column ec uuid;
insert into public.songs (artist_id, title, audio_path, duration_seconds)
select a, 'Chante A1', a || '/1.mp3', 200 from fx union all
select a, 'Chante A2', a || '/2.mp3', 200 from fx union all
select b, 'Chante B1', b || '/1.mp3', 200 from fx union all
select c, 'Chante C1', c || '/1.mp3', 200 from fx;
update fx set a1 = (select id from public.songs where title = 'Chante A1' and artist_id = fx.a),
              a2 = (select id from public.songs where title = 'Chante A2' and artist_id = fx.a),
              b1 = (select id from public.songs where title = 'Chante B1' and artist_id = fx.b),
              c1 = (select id from public.songs where title = 'Chante C1' and artist_id = fx.c);
grant all on fx to authenticated, anon;

-- The contest may not have started yet: start it now, for this test only (rolled back)
update public.settings set contest_start_month = date '2020-01-01' where id;

-- ---------- 1. joining ----------
do $$
declare f record; ok boolean;
begin
  select * into f from fx;

  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  begin perform public.contest_join(f.a1); ok := false; exception when others then ok := true; end;
  perform pg_temp.check(ok, 'a listener cannot join');

  perform pg_temp.as_user(f.b);
  begin perform public.contest_join(f.a1); ok := false; exception when others then ok := true; end;
  perform pg_temp.check(ok, 'an artist cannot join with someone else''s song');

  -- before the start date nobody can join
  reset role;
  update public.settings set contest_start_month = (public.contest_current_month() + interval '1 month')::date where id;
  perform pg_temp.as_user(f.a);
  set local role authenticated;
  begin perform public.contest_join(f.a1); ok := false; exception when others then ok := sqlerrm like 'Artist Contest la ap kòmanse%'; end;
  perform pg_temp.check(ok, 'nobody can join before the start date');
  reset role;
  update public.settings set contest_start_month = date '2020-01-01' where id;
  set local role authenticated;

  perform pg_temp.as_user(f.a);
  update fx set ea = public.contest_join(f.a1);
  begin perform public.contest_join(f.a2); ok := false; exception when others then ok := sqlerrm like 'Ou deja nan Artist Contest%'; end;
  perform pg_temp.check(ok, 'the song is locked for the month');

  perform pg_temp.as_user(f.b);
  update fx set eb = public.contest_join(f.b1);
  perform pg_temp.as_user(f.c);
  update fx set ec = public.contest_join(f.c1);

  perform pg_temp.as_user(null);
  set local role anon;
  begin perform public.contest_join(f.a1); ok := false; exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check(ok, 'a visitor cannot call contest_join');
  reset role;
end $$;

-- ---------- 2. contest donations ----------
do $$
declare f record; ok boolean; d uuid;
begin
  select * into f from fx;

  -- a visitor (no account) gives $40 to A: the song is filled in from the entry
  perform pg_temp.as_user(null);
  set local role anon;
  d := pg_temp.give(f.a, f.ea, 40, null);
  reset role;
  perform pg_temp.check((select song_id from public.donations where id = d) = f.a1, 'a contest donation is tied to the contest song');

  -- fans give $70 to A (total 110), $60 to B, $10 to C
  perform pg_temp.as_user(f.fan);
  set local role authenticated;
  perform pg_temp.give(f.a, f.ea, 70, f.fan);
  perform pg_temp.give(f.b, f.eb, 60, f.fan);
  perform pg_temp.give(f.c, f.ec, 10, f.fan);

  -- wrong artist for the entry
  begin perform pg_temp.give(f.b, f.ea, 5, f.fan); ok := false; exception when others then ok := true; end;
  perform pg_temp.check(ok, 'an entry cannot receive money for another artist');

  -- the artist cannot support himself
  perform pg_temp.as_user(f.a);
  begin perform pg_temp.give(f.a, f.ea, 500, f.a); ok := false; exception when others then ok := sqlerrm like 'Ou pa ka sipòte pwòp tèt ou%'; end;
  perform pg_temp.check(ok, 'an artist cannot support himself');
  reset role;

  -- pending money is not counted
  perform pg_temp.check((select total_usd from public.contest_leaderboard() where entry_id = f.ea) = 0, 'pending donations do not count');

  -- admin verifies everything
  update public.donations set status = 'verified', reviewed_at = now()
  where contest_entry_id in (f.ea, f.eb, f.ec);
  perform pg_temp.check((select total_usd from public.contest_leaderboard() where entry_id = f.ea) = 110, 'A has $110 verified');
  perform pg_temp.check((select artist_id from public.contest_leaderboard() limit 1) = f.a, 'the leaderboard is sorted by total');
end $$;

-- ---------- 3. the month ends (simulated: entries moved to last month) ----------
do $$
declare f record; ok boolean; n int; e record; v_sum bigint;
begin
  select * into f from fx;
  update public.artist_contest_entries
  set month = (public.contest_current_month() - interval '1 month')::date
  where id in (f.ea, f.eb, f.ec);

  -- the contest stopped by itself: no more contest donations for that month
  perform pg_temp.as_user(f.fan2);
  set local role authenticated;
  begin perform pg_temp.give(f.a, f.ea, 5, f.fan2); ok := false; exception when others then ok := sqlerrm like 'Artist Contest mwa sa a fini%'; end;
  perform pg_temp.check(ok, 'no contest donations after the month');
  -- a normal donation still works
  insert into public.donations (artist_id, amount_usd, exchange_rate, amount_htg, method, contact_type, contact_value, proof_path, donor_id)
  values (f.a, 5, 130, 650, 'moncash', 'whatsapp', '50938000000', 'pending/normal.jpg', f.fan2);

  -- nobody but the system can close a month
  begin perform public.contest_finalize_due(); ok := false; exception when insufficient_privilege then ok := true; end;
  perform pg_temp.check(ok, 'a user cannot call contest_finalize_due');
  begin perform public.admin_contest_finalize_due(); ok := false; exception when others then ok := true; end;
  perform pg_temp.check(ok, 'a non-admin cannot force the close');
  reset role;

  n := public.contest_finalize_due();
  perform pg_temp.check(n >= 3, 'the month is closed (' || n || ' entries)');
  perform pg_temp.check(public.contest_finalize_due() = 0, 'closing twice does nothing');

  -- A: $110 → tier 2, 5 % bonus = $5.50, 7-day boost
  select * into e from public.artist_contest_entries where id = f.ea;
  perform pg_temp.check(e.tier = 2 and e.final_total_usd = 110, 'A is tier 2');
  perform pg_temp.check(e.bonus_micro = 5500000, 'A gets a 5 % bonus ($5.50), got ' || coalesce(e.bonus_micro::text, 'null'));
  select sum(le.amount_micro) into v_sum from public.ledger_entries le join public.ledger_groups g on g.id = le.group_id
  where g.idempotency_key = 'contest_bonus:' || f.ea;
  perform pg_temp.check(v_sum = 0, 'the bonus ledger group is balanced');
  perform pg_temp.check((select amount_micro from public.ledger_entries le join public.ledger_groups g on g.id = le.group_id
                         where g.idempotency_key = 'contest_bonus:' || f.ea and le.account = 'artist') = 5500000, 'the bonus goes to A');
  perform pg_temp.check((select is_boosted and boost_expires_at > now() + interval '6 days' from public.songs where id = f.a1), 'A''s song is boosted 7 days');
  perform pg_temp.check(exists (select 1 from public.boost_purchases where target_id = f.a1 and source = 'contest' and duration_days = 7), 'the boost is in the history');

  -- B: $60 → tier 1, 2-day boost, no bonus
  select * into e from public.artist_contest_entries where id = f.eb;
  perform pg_temp.check(e.tier = 1 and e.bonus_micro is null, 'B is tier 1 without a bonus');
  perform pg_temp.check((select boost_expires_at between now() + interval '1 day' and now() + interval '3 days' from public.songs where id = f.b1), 'B''s song is boosted 2 days');

  -- C: $10 → nothing
  select * into e from public.artist_contest_entries where id = f.ec;
  perform pg_temp.check(e.tier = 0 and e.boost_until is null, 'C gets no reward');
  perform pg_temp.check(not (select is_boosted from public.songs where id = f.c1), 'C''s song is not boosted');
end $$;

-- ---------- 4. next month: same song not allowed ----------
do $$
declare f record; ok boolean;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.a);
  set local role authenticated;
  begin perform public.contest_join(f.a1); ok := false; exception when others then ok := sqlerrm like 'Ou te deja patisipe ak chante sa a mwa pase%'; end;
  perform pg_temp.check(ok, 'the same song cannot be used two months in a row');
  perform pg_temp.check(public.contest_join(f.a2) is not null, 'another song is fine');
  perform pg_temp.check((select entry_id from public.my_contest_status()) is not null, 'my_contest_status shows the new entry');
  perform pg_temp.check((select last_tier from public.my_contest_status()) = 2, 'my_contest_status shows last month''s result');
  reset role;
end $$;

select 'ALL CONTEST TESTS PASSED' as result;
rollback;
