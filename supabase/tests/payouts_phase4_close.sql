-- =====================================================================
-- TESTS: payouts phase 4 (monthly close)
-- Run in the Supabase SQL Editor AFTER migration 20270101000031.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL PHASE 4 TESTS PASSED'.
-- Failure = an error whose message starts with 'TEST FAILED'.
-- Month A = two months ago, month B = last month (Haiti time).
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

create function pg_temp.bal(p_uid uuid) returns record language plpgsql as $$
declare r record;
begin
  perform pg_temp.as_user(p_uid);
  select * into r from public.artist_balance_usd(p_uid);
  return r;
end;
$$;

create function pg_temp.avail(p_uid uuid) returns bigint language plpgsql as $$
declare v bigint;
begin
  perform pg_temp.as_user(p_uid);
  select available_micro into v from public.artist_balance_usd(p_uid);
  return v;
end;
$$;

create function pg_temp.artist_sum(p_artist uuid) returns bigint language sql as $$
  select coalesce(sum(amount_micro), 0)::bigint from public.ledger_entries where account = 'artist' and artist_id = p_artist;
$$;

create temp table fx as
select pg_temp.mk_user('c-owner@test.local', true) as owner,
       pg_temp.mk_user('c-feat@test.local', true)  as feat,
       pg_temp.mk_user('c-fin@test.local')         as fin,     -- admin + finance_admin
       pg_temp.mk_user('c-adm@test.local')         as adm,     -- plain admin
       pg_temp.mk_user('c-fan@test.local')         as fan,
       (date_trunc('month', now() at time zone 'America/Port-au-Prince') - interval '2 months')::date as month_a,
       (date_trunc('month', now() at time zone 'America/Port-au-Prince') - interval '1 month')::date  as month_b;
alter table fx add column solo uuid, add column duo uuid;
update fx set solo = pg_temp.mk_song(owner, 'Solo'), duo = pg_temp.mk_song(owner, 'Duo');
insert into public.song_artists (song_id, artist_id, split_percentage) select duo, feat, 50 from fx;
update public.profiles set is_admin = true where id in (select fin from fx union all select adm from fx);
insert into public.admin_roles (user_id, role) select fin, 'finance_admin' from fx;

-- Month A: 20 Solo + 10 Duo = 30 streams = 96000 micro. Month B: 10 Solo = 32000 micro.
select pg_temp.mk_streams(solo, fan, 20, month_a + 14) from fx;
select pg_temp.mk_streams(duo, fan, 10, month_a + 14) from fx;
select pg_temp.mk_streams(solo, fan, 10, month_b + 9) from fx;
select public.post_stream_earnings();

-- ---------- 1. who can confirm ----------
do $$
declare f record; v_ok boolean;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.owner);
  v_ok := false;
  begin perform public.confirm_stream_close(f.month_a); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'an artist cannot confirm');
  perform pg_temp.as_user(f.adm, 'aal2');
  v_ok := false;
  begin perform public.confirm_stream_close(f.month_a); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'a plain admin cannot confirm');
  perform pg_temp.check((public.admin_stream_closes(12) ->> 'can_confirm')::boolean = false, 'plain admin: can_confirm false');
  perform pg_temp.as_user(f.fin, 'aal1');
  v_ok := false;
  begin perform public.confirm_stream_close(f.month_a); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'a finance admin without 2FA cannot confirm');
  perform pg_temp.as_user(f.owner);
  v_ok := false;
  begin perform public.admin_stream_closes(12); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'an artist cannot read the closes');
  perform pg_temp.check(not has_function_privilege('anon', 'public.confirm_stream_close(date)', 'execute'), 'anon cannot execute confirm');
end $$;

-- ---------- 2. drafts ----------
do $$
declare f record;
begin
  select * into f from fx;
  perform pg_temp.check(public.create_stream_close_draft(f.month_a), 'draft for month A is created');
  perform pg_temp.check(not public.create_stream_close_draft(f.month_a), 'a second draft for month A does nothing');
  perform pg_temp.check(public.create_stream_close_draft(f.month_b), 'draft for month B is created');
  perform pg_temp.check(not public.create_stream_close_draft(date_trunc('month', now() at time zone 'America/Port-au-Prince')::date),
    'no draft for the current month');
  perform pg_temp.check((select count(*) from public.notifications where user_id = f.fin and link = '/admin/streams') = 2,
    'the finance admin is told about each draft');
end $$;

-- ---------- 3. before any confirmation, closed-month streams are held ----------
do $$
declare f record;
begin
  select * into f from fx;
  perform pg_temp.check(pg_temp.avail(f.owner) = 0, 'owner: nothing available before the close (got ' || pg_temp.avail(f.owner) || ')');
  perform pg_temp.check(pg_temp.avail(f.feat) = 0, 'featured: nothing available before the close');
end $$;

-- ---------- 4. months must be confirmed in order ----------
do $$
declare f record; v_ok boolean := false;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fin, 'aal2');
  begin perform public.confirm_stream_close(f.month_b); exception when others then v_ok := sqlerrm like '%earlier months%'; end;
  perform pg_temp.check(v_ok, 'month B cannot be confirmed before month A');
end $$;

-- ---------- 5. over budget: the pool factor cuts everyone the same ----------
do $$
declare f record; d jsonb; v_draft jsonb;
begin
  select * into f from fx;
  update public.payout_settings set monthly_stream_budget_micro = 48000 where id;     -- half of 96000
  perform pg_temp.as_user(f.fin, 'aal2');
  v_draft := public.admin_stream_closes(12) -> 'closes' -> 1;                          -- [0] = B, [1] = A
  perform pg_temp.check(v_draft ->> 'status' = 'draft' and (v_draft ->> 'owed_micro')::bigint = 96000, 'draft A shows 96000 owed');
  perform pg_temp.check((v_draft ->> 'factor')::numeric = 0.5, 'draft A shows factor 0.5');
  perform pg_temp.check((v_draft ->> 'artists_net_micro')::bigint = 48000, 'draft A: artists would get 48000');
  d := public.confirm_stream_close(f.month_a);
  perform pg_temp.check(d ->> 'status' = 'confirmed', 'month A confirmed');
  perform pg_temp.check((d ->> 'streams')::int = 30, '30 streams closed');
  perform pg_temp.check((select paid_micro from public.stream_month_closes where month = f.month_a) = 48000, 'paid 48000 = the budget');
  -- ledger total for the owner = month A after the factor (40000) + month B still held (32000)
  perform pg_temp.check(pg_temp.artist_sum(f.owner) = 40000 + 32000,
    'owner: A = Solo 64000 -> 32000 + Duo 16000 -> 8000, plus B 32000 = 72000 (got ' || pg_temp.artist_sum(f.owner) || ')');
  perform pg_temp.check(pg_temp.artist_sum(f.feat) = 8000, 'featured: 16000 -> 8000');
  perform pg_temp.check(pg_temp.avail(f.owner) = 40000, 'owner: 40000 available after the close');
  perform pg_temp.check(pg_temp.avail(f.feat) = 8000, 'featured: 8000 available after the close');
  perform pg_temp.check((select count(*) from public.notifications where user_id = f.owner and link = '/dashboard/streams') = 1, 'owner notified once');
  perform pg_temp.check(exists (select 1 from public.audit_log where action = 'stream_close.confirmed' and actor_id = f.fin), 'audit log written');
end $$;

-- ---------- 6. confirming twice does nothing ----------
do $$
declare f record; v_before bigint; v_groups integer; d jsonb;
begin
  select * into f from fx;
  v_before := pg_temp.artist_sum(f.owner);
  select count(*) into v_groups from public.ledger_groups;
  perform pg_temp.as_user(f.fin, 'aal2');
  d := public.confirm_stream_close(f.month_a);
  perform pg_temp.check((d ->> 'already_confirmed')::boolean, 'second confirmation reports already_confirmed');
  perform pg_temp.check(pg_temp.artist_sum(f.owner) = v_before, 'no money moved');
  perform pg_temp.check((select count(*) from public.ledger_groups) = v_groups, 'no new ledger group');
end $$;

-- ---------- 7. a late stream of month A rolls into month B; under budget = full rate ----------
do $$
declare f record; d jsonb;
begin
  select * into f from fx;
  perform pg_temp.mk_streams(f.solo, f.fan, 1, f.month_a + 20);          -- approved late, dated in month A
  perform public.post_stream_earnings();
  perform pg_temp.check(pg_temp.avail(f.owner) = 40000, 'the late stream is held until the next close');
  update public.payout_settings set monthly_stream_budget_micro = 100000000 where id;
  perform pg_temp.as_user(f.fin, 'aal2');
  d := public.confirm_stream_close(f.month_b);
  perform pg_temp.check((d ->> 'factor')::numeric = 1, 'month B under budget: factor 1');
  perform pg_temp.check((d ->> 'streams')::int = 11, 'month B closes its 10 streams + the late one');
  perform pg_temp.check((select adjustment_group_id from public.stream_month_closes where month = f.month_b) is null, 'no adjustment under budget');
  perform pg_temp.check(pg_temp.avail(f.owner) = 40000 + 35200, 'owner: + 11 x 3200 available');
end $$;

-- ---------- 8. the ledger is still balanced ----------
do $$
begin
  perform pg_temp.check((select coalesce(sum(amount_micro), 0) from public.ledger_entries) = 0, 'all entries sum to 0');
  perform pg_temp.check(not exists (
    select 1 from public.ledger_entries group by group_id having sum(amount_micro) <> 0), 'every group sums to 0');
  perform pg_temp.check(not exists (
    select 1 from public.ledger_groups g where g.kind = 'stream_earning' and g.effective_at < public.current_month_start()
      and not exists (select 1 from public.stream_close_groups c where c.group_id = g.id)
      and exists (select 1 from public.ledger_entries le where le.group_id = g.id and le.artist_id in (select owner from fx))),
    'every closed-month stream group of the test artist is closed');
end $$;

-- ---------- 9. an older month without a draft row, with an artist who deleted the account ----------
do $$
declare f record; v_gone uuid; v_song uuid; v_month_c date; d jsonb;
begin
  select * into f from fx;
  v_month_c := (f.month_a - interval '1 month')::date;     -- three months ago, never drafted
  v_gone := pg_temp.mk_user('c-gone@test.local', true);
  v_song := pg_temp.mk_song(v_gone, 'Gone');
  perform pg_temp.mk_streams(v_song, f.fan, 2, v_month_c + 3);
  perform pg_temp.mk_streams(f.solo, f.fan, 1, v_month_c + 5);
  perform public.post_stream_earnings();
  delete from auth.users where id = v_gone;               -- the ledger keeps the money lines
  perform pg_temp.check(exists (select 1 from public.stream_months_to_close() m where m = v_month_c),
    'the older month is listed as waiting for a close');
  perform pg_temp.check(not exists (select 1 from public.stream_months_to_close() m where m = f.month_b),
    'month B (confirmed) is not listed again');
  perform pg_temp.as_user(f.fin, 'aal2');
  d := public.confirm_stream_close(v_month_c);
  perform pg_temp.check(d ->> 'status' = 'confirmed' and (d ->> 'streams')::int = 1,
    'the close works even though an artist was deleted (1 stream still linked, the deleted song''s streams are gone)');
  perform pg_temp.check(not exists (select 1 from public.notifications where user_id = v_gone), 'no notification for the deleted account');
  perform pg_temp.check(pg_temp.avail(f.owner) = 40000 + 35200 + 3200, 'owner: + 3200 from that month');
end $$;

-- ---------- 10. the ledger is still balanced after everything ----------
do $$
begin
  perform pg_temp.check((select coalesce(sum(amount_micro), 0) from public.ledger_entries) = 0, 'all entries sum to 0 (end)');
end $$;

rollback;

select 'ALL PHASE 4 TESTS PASSED' as result;
