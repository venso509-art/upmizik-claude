-- =====================================================================
-- TESTS: payouts phase 2 (ledger)
-- Run in the Supabase SQL Editor AFTER migration 20270101000029.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL PHASE 2 TESTS PASSED'.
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

-- n valid streams on a song today
create function pg_temp.mk_streams(p_song uuid, p_listener uuid, p_n integer, p_rate bigint default 3200) returns void language plpgsql as $$
declare v_play uuid; v_artist uuid; i integer;
begin
  select artist_id into v_artist from public.songs where id = p_song;
  for i in 1..p_n loop
    insert into public.song_plays (song_id, artist_id, user_id) values (p_song, v_artist, p_listener) returning id into v_play;
    insert into public.valid_streams (play_id, song_id, artist_id, listener_id, day, rate_micro, status)
    values (v_play, p_song, v_artist, p_listener, (now() at time zone 'America/Port-au-Prince')::date, p_rate, 'valid');
  end loop;
end;
$$;

create function pg_temp.artist_sum(p_artist uuid, p_song uuid default null) returns bigint language sql as $$
  select coalesce(sum(amount_micro), 0)::bigint from public.ledger_entries
  where account = 'artist' and artist_id = p_artist and (p_song is null or song_id = p_song);
$$;

create function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end;
$$;

create temp table fx as
select pg_temp.mk_user('l-owner@test.local', true) as owner,
       pg_temp.mk_user('l-feat@test.local', true)  as feat,
       pg_temp.mk_user('l-fan@test.local')         as fan;
alter table fx add column solo uuid, add column duo uuid, add column trio uuid;
update fx set solo = pg_temp.mk_song(owner, 'Solo'), duo = pg_temp.mk_song(owner, 'Duo'), trio = pg_temp.mk_song(owner, 'Trio');
insert into public.song_artists (song_id, artist_id, split_percentage) select duo, feat, 50 from fx;
insert into public.song_artists (song_id, artist_id, split_percentage) select trio, feat, 33.33 from fx;
insert into public.song_splits (song_id, collaborator_name, collaborator_role, percentage) select trio, 'Beatmaker', 'Producer', 33.33 from fx;

-- ---------- 1. conversions ----------
do $$
begin
  perform pg_temp.check(public.htg_to_micro(145, 145) = 1000000, '145 HTG = 1 USD');
  perform pg_temp.check(public.htg_to_micro(0.01, 145) = 69, '0.01 HTG rounds to 69 micro-USD');
  perform pg_temp.check(public.htg_to_micro(500, 145) = 3448276, '500 HTG = 3.448276 USD');
end $$;

-- ---------- 2. one stream, no split: exactly 3200 micro to the owner ----------
do $$
declare f record;
begin
  select * into f from fx;
  perform pg_temp.mk_streams(f.solo, f.fan, 1);
  perform public.post_stream_earnings();
  perform pg_temp.check(pg_temp.artist_sum(f.owner, f.solo) = 3200, 'one stream credits exactly 3200 micro-USD');
  perform pg_temp.check((select count(*) from public.valid_streams where song_id = f.solo and ledger_group_id is null) = 0, 'the stream is marked as posted');
end $$;

-- ---------- 3. splits: 50% featuring, and 33.33% + 33.33% with the remainder to the owner ----------
do $$
declare f record; v_collab bigint;
begin
  select * into f from fx;
  perform pg_temp.mk_streams(f.duo, f.fan, 1);
  perform pg_temp.mk_streams(f.trio, f.fan, 1);
  perform public.post_stream_earnings();
  perform pg_temp.check(pg_temp.artist_sum(f.feat, f.duo) = 1600 and pg_temp.artist_sum(f.owner, f.duo) = 1600, '50% featuring: 1600 + 1600');
  select coalesce(sum(amount_micro), 0) into v_collab from public.ledger_entries where account = 'collaborators_payable' and song_id = f.trio;
  perform pg_temp.check(v_collab = 1066, 'collaborator 33.33% of 3200 is floored to 1066 (got ' || v_collab || ')');
  perform pg_temp.check(pg_temp.artist_sum(f.feat, f.trio) = 1066, 'featuring 33.33% is floored to 1066');
  perform pg_temp.check(pg_temp.artist_sum(f.owner, f.trio) = 1068, 'the owner gets the remainder 1068');
end $$;

-- ---------- 4. running the job twice never pays twice ----------
do $$
declare f record; v_before bigint; v_groups integer;
begin
  select * into f from fx;
  perform pg_temp.mk_streams(f.solo, f.fan, 3);
  perform public.post_stream_earnings();
  v_before := pg_temp.artist_sum(f.owner);
  select count(*) into v_groups from public.ledger_groups where kind = 'stream_earning';
  perform public.post_stream_earnings();
  perform public.post_stream_earnings();
  perform pg_temp.check(pg_temp.artist_sum(f.owner) = v_before, 'a second and third run change nothing');
  perform pg_temp.check((select count(*) from public.ledger_groups where kind = 'stream_earning') = v_groups, 'no new groups on re-run');
  perform pg_temp.check(pg_temp.artist_sum(f.owner, f.solo) = 4 * 3200, '4 streams on Solo = 12800');
end $$;

-- ---------- 5. same idempotency key twice = one group ----------
do $$
declare f record; g1 uuid; g2 uuid;
begin
  select * into f from fx;
  g1 := public.post_ledger_group('test:adj:1', 'adjustment', now(), null, null,
          jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', f.feat, 'amount_micro', 500),
                            jsonb_build_object('account', 'opening', 'amount_micro', -500)));
  g2 := public.post_ledger_group('test:adj:1', 'adjustment', now(), null, null,
          jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', f.feat, 'amount_micro', 500),
                            jsonb_build_object('account', 'opening', 'amount_micro', -500)));
  perform pg_temp.check(g1 = g2, 'same key returns the same group');
  perform pg_temp.check((select count(*) from public.ledger_entries where group_id = g1) = 2, 'and posts its entries once');
end $$;

-- ---------- 6. append-only: no update, no delete ----------
do $$
declare v_ok boolean := false;
begin
  begin
    update public.ledger_entries set amount_micro = amount_micro + 1 where id = (select max(id) from public.ledger_entries);
  exception when others then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'updating a ledger row is refused');
  v_ok := false;
  begin
    delete from public.ledger_entries where id = (select max(id) from public.ledger_entries);
  exception when others then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'deleting a ledger row is refused');
end $$;

-- ---------- 7. an unbalanced group is refused at commit ----------
do $$
declare v_ok boolean := false; f record;
begin
  select * into f from fx;
  begin
    perform public.post_ledger_group('test:unbalanced', 'adjustment', now(), null, null,
      jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', f.feat, 'amount_micro', 999)));
    set constraints public.ledger_balanced immediate;
  exception when others then v_ok := true;
  end;
  set constraints public.ledger_balanced deferred;
  perform pg_temp.check(v_ok, 'a group that does not sum to 0 is refused');
end $$;

-- ---------- 8. balance: USD 20 minimum, just under and exactly at ----------
do $$
declare f record; b record; v_min bigint;
begin
  select * into f from fx;
  select min_withdrawal_micro into v_min from public.payout_settings where id;
  -- closed month: 19.999999 USD
  perform public.post_ledger_group('test:closed:1', 'adjustment', public.current_month_start() - interval '1 day', null, null,
    jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', f.fan, 'amount_micro', 19999999),
                      jsonb_build_object('account', 'opening', 'amount_micro', -19999999)));
  -- this month: 5 USD (not withdrawable yet)
  perform public.post_ledger_group('test:month:1', 'tip', now(), null, null,
    jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', f.fan, 'amount_micro', 5000000),
                      jsonb_build_object('account', 'platform_receipts', 'amount_micro', -5000000)));
  perform pg_temp.as_user(f.fan);
  select * into b from public.artist_balance_usd(f.fan);
  perform pg_temp.check(b.available_micro = 19999999, 'available is 19.999999 (this month excluded), got ' || b.available_micro);
  perform pg_temp.check(b.available_micro < v_min, 'just under USD 20 cannot be withdrawn');
  perform pg_temp.check(b.this_month_micro = 5000000, 'this month shows 5 USD');
  perform public.post_ledger_group('test:closed:2', 'adjustment', public.current_month_start() - interval '1 day', null, null,
    jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', f.fan, 'amount_micro', 1),
                      jsonb_build_object('account', 'opening', 'amount_micro', -1)));
  select * into b from public.artist_balance_usd(f.fan);
  perform pg_temp.check(b.available_micro = v_min, 'exactly USD 20 is withdrawable');
  -- another account cannot read this balance
  perform pg_temp.as_user(f.feat);
  perform pg_temp.check(not exists (select 1 from public.artist_balance_usd(f.fan)), 'an artist cannot read another balance');
end $$;

-- ---------- 9. an old HTG withdrawal marked paid is posted once ----------
do $$
declare f record; v_payout uuid; v_before bigint;
begin
  select * into f from fx;
  v_before := pg_temp.artist_sum(f.owner);
  insert into public.payouts (artist_id, method, phone, amount_htg, status)
  values (f.owner, 'moncash', '50912345678', 145, 'pending') returning id into v_payout;
  perform pg_temp.check(pg_temp.artist_sum(f.owner) = v_before, 'a pending withdrawal posts nothing');
  update public.payouts set status = 'paid', reference = 'TEST-REF', processed_at = now() where id = v_payout;
  perform pg_temp.check(pg_temp.artist_sum(f.owner) = v_before - 1000000, 'a paid 145 HTG withdrawal debits 1 USD');
  update public.payouts set admin_note = 'note' where id = v_payout;
  update public.payouts set status = 'paid' where id = v_payout;
  perform pg_temp.check(pg_temp.artist_sum(f.owner) = v_before - 1000000, 'it is never debited twice');
end $$;

-- ---------- 9b. a withdrawal marked paid by mistake, then rejected, then paid again ----------
do $$
declare f record; v_payout uuid; v_before bigint;
begin
  select * into f from fx;
  v_before := pg_temp.artist_sum(f.feat);
  insert into public.payouts (artist_id, method, phone, amount_htg, status)
  values (f.feat, 'natcash', '50912345679', 290, 'pending') returning id into v_payout;
  update public.payouts set status = 'paid', reference = 'OOPS', processed_at = now() where id = v_payout;
  perform pg_temp.check(pg_temp.artist_sum(f.feat) = v_before - 2000000, 'paid by mistake: debited 2 USD');
  update public.payouts set status = 'rejected', admin_note = 'mistake' where id = v_payout;
  perform pg_temp.check(pg_temp.artist_sum(f.feat) = v_before, 'set back to rejected: the 2 USD come back');
  update public.payouts set status = 'paid', reference = 'REAL' where id = v_payout;
  perform pg_temp.check(pg_temp.artist_sum(f.feat) = v_before - 2000000, 'paid again for real: debited once more');
end $$;

-- ---------- 9c. a cancelled earning this month never makes the balance negative ----------
do $$
declare f record; b0 record; b1 record;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.feat);
  select * into b0 from public.artist_balance_usd(f.feat);
  perform public.post_ledger_group('earning:test-cancel', 'tip', now(), null, null,
    jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', f.feat, 'amount_micro', 7000000),
                      jsonb_build_object('account', 'platform_receipts', 'amount_micro', -7000000)));
  perform public.reverse_ledger_group('earning:test-cancel', 'earning-rev:test-cancel', 'adjustment');
  select * into b1 from public.artist_balance_usd(f.feat);
  perform pg_temp.check(b1.available_micro = b0.available_micro, 'tip then its cancellation leaves available unchanged');
  perform pg_temp.check(b1.this_month_micro = b0.this_month_micro, 'and this month unchanged');
end $$;

-- ---------- 9d. splits above 100% are capped and stay balanced ----------
do $$
declare f record; s uuid;
begin
  select * into f from fx;
  s := pg_temp.mk_song(f.owner, 'Over 100');
  insert into public.song_splits (song_id, collaborator_name, collaborator_role, percentage) values (s, 'Big producer', 'Producer', 60);
  insert into public.song_artists (song_id, artist_id, split_percentage) values (s, f.feat, 50);
  perform pg_temp.mk_streams(s, f.fan, 1);
  perform public.post_stream_earnings();
  set constraints public.ledger_balanced immediate;
  set constraints public.ledger_balanced deferred;
  perform pg_temp.check((select count(*) from public.valid_streams where song_id = s and ledger_group_id is not null) = 1, 'the batch was posted');
  perform pg_temp.check(pg_temp.artist_sum(f.feat, s) = 1280, 'featuring capped at what is left (1280)');
  perform pg_temp.check(pg_temp.artist_sum(f.owner, s) = 0, 'nothing left for the owner');
end $$;

-- ---------- 9e. stream earnings wait for the month close ----------
do $$
declare f record; b record;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.owner);
  select * into b from public.artist_balance_usd(f.owner);
  perform pg_temp.check(b.streams_pending_close_micro >= 3200, 'stream earnings are shown as pending close');
  -- a stream credit from LAST month is still not withdrawable until a close confirms it
  perform public.post_ledger_group('test:old-stream', 'stream_earning', public.current_month_start() - interval '2 days', null, null,
    jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', f.owner, 'amount_micro', 9000000),
                      jsonb_build_object('account', 'stream_pool', 'amount_micro', -9000000)));
  perform pg_temp.check((select available_micro from public.artist_balance_usd(f.owner)) = b.available_micro,
    'last month streams stay out of available until the close');
end $$;

-- ---------- 10. the whole ledger sums to 0 ----------
do $$
begin
  perform pg_temp.check((select coalesce(sum(amount_micro), 0) from public.ledger_entries) = 0, 'all entries sum to 0');
  perform pg_temp.check(not exists (
    select 1 from public.ledger_entries group by group_id having sum(amount_micro) <> 0), 'every group sums to 0');
end $$;

rollback;

select 'ALL PHASE 2 TESTS PASSED' as result;
