-- =====================================================================
-- TESTS: payouts phase 5a (finance settings + stream review)
-- Run in the Supabase SQL Editor AFTER migration 20270101000032.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL PHASE 5A TESTS PASSED'.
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

create function pg_temp.as_user(p_uid uuid, p_aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;

-- n streams under review today (or p_age old)
create function pg_temp.mk_review(p_song uuid, p_listener uuid, p_n integer, p_age interval default '0') returns uuid[] language plpgsql as $$
declare v_play uuid; v_artist uuid; v_ids uuid[] := '{}'; v_id uuid; i integer;
begin
  select artist_id into v_artist from public.songs where id = p_song;
  for i in 1..p_n loop
    insert into public.song_plays (song_id, artist_id, user_id, listened_ms) values (p_song, v_artist, p_listener, 31000) returning id into v_play;
    insert into public.valid_streams (play_id, song_id, artist_id, listener_id, day, rate_micro, status, flags, validated_at)
    values (v_play, p_song, v_artist, p_listener, ((now() - p_age) at time zone 'America/Port-au-Prince')::date, 3200,
            'under_review', array['shared_ip'], now() - p_age)
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end;
$$;

create temp table fx as
select pg_temp.mk_user('f-owner@test.local', true) as owner,
       pg_temp.mk_user('f-fin@test.local')         as fin,
       pg_temp.mk_user('f-adm@test.local')         as adm,
       pg_temp.mk_user('f-fan@test.local')         as fan;
alter table fx add column solo uuid;
update fx set solo = pg_temp.mk_song(owner, 'Solo');
update public.profiles set is_admin = true where id in (select fin from fx union all select adm from fx);
insert into public.admin_roles (user_id, role) select fin, 'finance_admin' from fx;

-- ---------- 1. only the finance admin with 2FA can change settings or review ----------
do $$
declare f record; v_ok boolean;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.adm, 'aal2');
  v_ok := false;
  begin perform public.admin_update_payout_settings('{"stream_min_seconds": 40}'); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'a plain admin cannot change settings');
  v_ok := false;
  begin perform public.admin_review_streams(array[gen_random_uuid()], 'approve'); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'a plain admin cannot review');
  perform pg_temp.as_user(f.fin, 'aal1');
  v_ok := false;
  begin perform public.admin_update_payout_settings('{"stream_min_seconds": 40}'); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'the finance admin needs 2FA');
  perform pg_temp.as_user(f.owner);
  v_ok := false;
  begin perform public.admin_finance_audit(10); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'an artist cannot read the finance audit');
  perform pg_temp.check(not has_function_privilege('anon', 'public.admin_update_payout_settings(jsonb)', 'execute'), 'anon cannot change settings');
end $$;

-- ---------- 2. settings change: saved, audited with before/after, rate never retroactive ----------
do $$
declare f record; v jsonb; v_old_rate bigint := public.stream_rate_at(now() - interval '1 minute'); a record;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fin, 'aal2');
  v := public.admin_update_payout_settings('{"rate_micro": 4000, "monthly_stream_budget_micro": 150000000, "payouts_paused": true}');
  perform pg_temp.check((v ->> 'rate_micro')::bigint = 4000, 'new rate is 4000');
  perform pg_temp.check((select monthly_stream_budget_micro from public.payout_settings where id) = 150000000, 'budget saved');
  perform pg_temp.check((select payouts_paused from public.payout_settings where id), 'payouts paused');
  perform pg_temp.check(public.stream_rate_at(now() - interval '1 minute') = v_old_rate, 'the old rate still applies to the past');
  select * into a from public.audit_log where action = 'payout_settings.updated' and actor_id = f.fin order by created_at desc limit 1;
  perform pg_temp.check(a.details -> 'before' ->> 'payouts_paused' = 'false' and a.details -> 'after' ->> 'payouts_paused' = 'true',
    'audit has before and after');
  perform pg_temp.check((a.details -> 'after' ->> 'rate_micro')::bigint = 4000, 'audit has the new rate');
end $$;

-- ---------- 3. bad values change nothing ----------
do $$
declare f record; v_ok boolean;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fin, 'aal2');
  v_ok := false;
  begin perform public.admin_update_payout_settings('{"stream_min_seconds": 1}'); exception when check_violation then v_ok := true; end;
  perform pg_temp.check(v_ok, '1 second is refused');
  v_ok := false;
  begin perform public.admin_update_payout_settings('{"ledger_htg_per_usd": 130}'); exception when others then v_ok := sqlerrm like 'Unknown setting%'; end;
  perform pg_temp.check(v_ok, 'the bridge rate cannot be edited here');
  v_ok := false;
  begin perform public.admin_update_payout_settings('{"rate_micro": 0}'); exception when others then v_ok := sqlerrm like 'Invalid rate%'; end;
  perform pg_temp.check(v_ok, 'a zero rate is refused');
  perform pg_temp.check((select stream_min_seconds from public.payout_settings where id) <> 1, 'nothing was saved');
end $$;

-- ---------- 4. review: approve pays, reject never pays, only waiting streams move ----------
do $$
declare f record; v_ok_ids uuid[]; v_bad_ids uuid[]; v_n integer;
begin
  select * into f from fx;
  v_ok_ids := pg_temp.mk_review(f.solo, f.fan, 3);
  v_bad_ids := pg_temp.mk_review(f.solo, f.fan, 2);
  perform pg_temp.as_user(f.fin, 'aal2');
  v_n := public.admin_review_streams(v_ok_ids, 'approve', 'checked by hand');
  perform pg_temp.check(v_n = 3, '3 approved');
  perform pg_temp.check((select count(*) from public.valid_streams where id = any (v_ok_ids) and status = 'valid' and ledger_group_id is not null) = 3,
    'approved streams are valid and posted to the ledger');
  perform pg_temp.check((select coalesce(sum(amount_micro), 0) from public.ledger_entries where account = 'artist' and artist_id = f.owner) = 3 * 3200,
    'the artist is credited 3 x 3200 (original rate, not the new 4000)');
  v_n := public.admin_review_streams(v_bad_ids, 'reject');
  perform pg_temp.check(v_n = 2, '2 rejected');
  perform pg_temp.check((select count(*) from public.valid_streams where id = any (v_bad_ids) and status = 'rejected' and ledger_group_id is null) = 2,
    'rejected streams are never posted');
  v_n := public.admin_review_streams(v_ok_ids, 'reject');
  perform pg_temp.check(v_n = 0, 'an already approved stream cannot be rejected afterwards');
  perform pg_temp.check(exists (select 1 from public.audit_log where action = 'streams.approved' and details ->> 'note' = 'checked by hand'),
    'the review is in the audit log with its note');
  perform pg_temp.check(exists (select 1 from public.admin_finance_audit(50) x where x.action = 'streams.rejected'), 'finance audit lists it');
end $$;

-- ---------- 5. streams under review for more than 30 days are rejected by the job ----------
do $$
declare f record; v_old uuid[]; v_new uuid[];
begin
  select * into f from fx;
  v_old := pg_temp.mk_review(f.solo, f.fan, 2, interval '31 days');
  v_new := pg_temp.mk_review(f.solo, f.fan, 1, interval '29 days');
  perform public.expire_stream_reviews();
  perform pg_temp.check((select count(*) from public.valid_streams where id = any (v_old) and status = 'rejected' and 'review_expired' = any (flags)) = 2,
    'streams older than 30 days are rejected and marked');
  perform pg_temp.check((select status from public.valid_streams where id = v_new[1]) = 'under_review', 'a 29-day-old stream still waits');
end $$;

-- ---------- 6. approving a stream of an artist without a plan gives unpaid_plan ----------
do $$
declare f record; v_free uuid; v_song uuid; v_ids uuid[];
begin
  select * into f from fx;
  v_free := pg_temp.mk_user('f-free@test.local', true);
  v_song := pg_temp.mk_song(v_free, 'Free');
  update public.profiles set plan_until = now() - interval '1 day' where id = v_free;   -- plan expired
  v_ids := pg_temp.mk_review(v_song, f.fan, 1);
  perform pg_temp.as_user(f.fin, 'aal2');
  perform public.admin_review_streams(v_ids, 'approve');
  perform pg_temp.check((select status from public.valid_streams where id = v_ids[1]) = 'unpaid_plan', 'no plan: approved as unpaid_plan');
  perform pg_temp.check(not exists (select 1 from public.ledger_entries where artist_id = v_free), 'and nothing is paid');
end $$;

-- ---------- 7. the pause switch blocks withdrawals in the database ----------
do $$
declare f record; v_ok boolean := false; v_id uuid;
begin
  select * into f from fx;
  perform pg_temp.check((select payouts_paused from public.payout_settings where id), 'payouts are paused (from test 2)');
  begin
    insert into public.payouts (artist_id, method, phone, amount_htg, status) values (f.owner, 'moncash', '50912345678', 500, 'pending');
  exception when others then v_ok := sqlerrm like '%paused%';
  end;
  perform pg_temp.check(v_ok, 'no new withdrawal while paused');
  update public.payout_settings set payouts_paused = false where id;
  insert into public.payouts (artist_id, method, phone, amount_htg, status) values (f.owner, 'moncash', '50912345678', 500, 'pending') returning id into v_id;
  update public.payout_settings set payouts_paused = true where id;
  v_ok := false;
  begin
    update public.payouts set status = 'paid', reference = 'X', processed_at = now() where id = v_id;
  exception when others then v_ok := sqlerrm like '%paused%';
  end;
  perform pg_temp.check(v_ok, 'no withdrawal marked paid while paused');
  update public.payouts set status = 'rejected', admin_note = 'paused test' where id = v_id;
  perform pg_temp.check((select status from public.payouts where id = v_id) = 'rejected', 'rejecting still works while paused');
end $$;

-- ---------- 8. the ledger is still balanced ----------
do $$
begin
  perform pg_temp.check((select coalesce(sum(amount_micro), 0) from public.ledger_entries) = 0, 'all entries sum to 0');
end $$;

rollback;

select 'ALL PHASE 5A TESTS PASSED' as result;
