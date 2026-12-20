-- =====================================================================
-- TESTS: payouts phase 5b (USD withdrawals)
-- Run in the Supabase SQL Editor AFTER migration 20270101000033.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL PHASE 5B TESTS PASSED'.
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

create function pg_temp.avail(p_uid uuid) returns bigint language plpgsql as $$
declare v bigint;
begin
  perform pg_temp.as_user(p_uid);
  select available_micro into v from public.artist_balance_usd(p_uid);
  return v;
end;
$$;

create function pg_temp.bal(p_uid uuid, p_col text) returns bigint language plpgsql as $$
declare v bigint;
begin
  perform pg_temp.as_user(p_uid);
  execute format('select %I from public.artist_balance_usd($1)', p_col) into v using p_uid;
  return v;
end;
$$;

-- credit an artist with an old (last-month) tip so it is available now
create function pg_temp.credit(p_uid uuid, p_micro bigint) returns void language plpgsql as $$
begin
  perform public.post_ledger_group('test-credit:' || gen_random_uuid(), 'tip', public.current_month_start() - interval '10 days',
    'test', null,
    jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', p_uid, 'amount_micro', p_micro),
                      jsonb_build_object('account', 'platform_receipts', 'amount_micro', -p_micro)));
end;
$$;

create function pg_temp.req(p_uid uuid, p_micro bigint, p_pin text default '1234') returns jsonb language plpgsql as $$
begin
  perform pg_temp.as_user(p_uid);
  return public.request_withdrawal(p_micro, 'moncash', '509 3412 3456', p_pin);
end;
$$;

create temp table fx as
select pg_temp.mk_user('w-art@test.local', true)   as art,
       pg_temp.mk_user('w-new@test.local', true)   as newbie,
       pg_temp.mk_user('w-other@test.local', true) as other,
       pg_temp.mk_user('w-fin@test.local')         as fin,
       pg_temp.mk_user('w-adm@test.local')         as adm;
update public.profiles set approved_at = now() - interval '4 months' where id in (select art from fx union all select other from fx);
update public.profiles set approved_at = now() - interval '1 month' where id in (select newbie from fx);
update public.profiles set is_admin = true where id in (select fin from fx union all select adm from fx);
insert into public.admin_roles (user_id, role) select fin, 'finance_admin' from fx;
insert into public.artist_private (user_id, pin_hash)
select x, extensions.crypt('1234', extensions.gen_salt('bf')) from fx, unnest(array[art, newbie, other]) x
on conflict (user_id) do update set pin_hash = excluded.pin_hash, pin_failed_attempts = 0, pin_locked_until = null;
select pg_temp.credit(art, 50000000), pg_temp.credit(newbie, 50000000) from fx;     -- USD 50 each
update public.payout_settings set payouts_paused = false where id;

-- ---------- 1. request checks ----------
do $$
declare f record; r jsonb;
begin
  select * into f from fx;
  perform pg_temp.check(pg_temp.avail(f.art) = 50000000, 'the artist has USD 50 available');
  r := pg_temp.req(f.art, 25000000, '9999');
  perform pg_temp.check(not (r ->> 'ok')::boolean and r ->> 'error' like 'PIN nan pa kòrèk%', 'wrong PIN refused');
  r := pg_temp.req(f.art, 10000000);
  perform pg_temp.check(not (r ->> 'ok')::boolean and r ->> 'error' like 'Montan minimòm%', 'below USD 20 refused');
  r := pg_temp.req(f.art, 60000000);
  perform pg_temp.check(not (r ->> 'ok')::boolean and r ->> 'error' like 'Montan an depase%', 'more than available refused');
  r := pg_temp.req(f.newbie, 25000000);
  perform pg_temp.check(not (r ->> 'ok')::boolean and r ->> 'error' like 'Ou ka mande retrè apati%', 'before 3 months refused');
  perform pg_temp.check((select pin_failed_attempts from public.artist_private where user_id = f.art) = 0, 'a good PIN resets the failed attempts');
end $$;

-- ---------- 2. a good request holds the money; only one open at a time ----------
do $$
declare f record; r jsonb;
begin
  select * into f from fx;
  r := pg_temp.req(f.art, 25000000);
  perform pg_temp.check((r ->> 'ok')::boolean, 'request accepted: ' || coalesce(r ->> 'error', ''));
  perform pg_temp.check(pg_temp.avail(f.art) = 25000000, 'available drops to USD 25');
  perform pg_temp.check(pg_temp.bal(f.art, 'pending_withdrawal_micro') = 25000000, 'USD 25 shown as pending');
  perform pg_temp.check((select phone from public.withdrawals where id = (r ->> 'id')::uuid) = '50934123456', 'phone is cleaned');
  r := pg_temp.req(f.art, 20000000);
  perform pg_temp.check(not (r ->> 'ok')::boolean and r ->> 'error' like '%k ap tann deja%', 'a second open request is refused');
  perform pg_temp.check(exists (select 1 from public.notifications where user_id = f.fin and link = '/admin/finans'), 'finance admin notified');
end $$;

-- ---------- 3. permissions on the queue ----------
do $$
declare f record; v_ok boolean; v_id uuid;
begin
  select * into f from fx;
  select id into v_id from public.withdrawals where artist_id = f.art;
  perform pg_temp.as_user(f.art);
  v_ok := false;
  begin perform public.admin_withdrawal_action(v_id, 'approve'); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'an artist cannot approve');
  perform pg_temp.as_user(f.adm, 'aal2');
  v_ok := false;
  begin perform public.admin_withdrawal_action(v_id, 'approve'); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'a plain admin cannot approve');
  perform pg_temp.check((select count(*) from public.admin_withdrawals(10) w where w.id = v_id) = 1, 'a plain admin can read the queue');
  perform pg_temp.check(not has_function_privilege('anon', 'public.request_withdrawal(bigint, public.donation_method, text, text)', 'execute'), 'anon cannot request');
  -- RLS: another artist cannot see it
  perform pg_temp.as_user(f.other);
  set local role authenticated;
  perform pg_temp.check((select count(*) from public.withdrawals where id = v_id) = 0, 'another artist cannot see the withdrawal');
  reset role;
  perform pg_temp.as_user(f.art);
  set local role authenticated;
  perform pg_temp.check((select count(*) from public.withdrawals where id = v_id) = 1, 'the artist sees their own withdrawal');
  reset role;
end $$;

-- ---------- 4. approve, then pay with the HTG rate ----------
do $$
declare f record; v_id uuid; v_ok boolean := false; w record; d jsonb;
begin
  select * into f from fx;
  select id into v_id from public.withdrawals where artist_id = f.art;
  perform pg_temp.as_user(f.fin, 'aal2');
  begin perform public.admin_withdrawal_action(v_id, 'pay', null, 130, 'REF1'); exception when others then v_ok := sqlerrm like 'Approve the withdrawal%'; end;
  perform pg_temp.check(v_ok, 'cannot pay before approving');
  perform public.admin_withdrawal_action(v_id, 'approve');
  v_ok := false;
  begin perform public.admin_withdrawal_action(v_id, 'pay', null, 130, ''); exception when others then v_ok := sqlerrm like '%reference%'; end;
  perform pg_temp.check(v_ok, 'a reference is required');
  perform public.admin_withdrawal_action(v_id, 'pay', null, 130.5, 'MC-123');
  select * into w from public.withdrawals where id = v_id;
  perform pg_temp.check(w.status = 'paid' and w.amount_htg = 3262.50 and w.htg_per_usd = 130.5, 'paid: USD 25 x 130.5 = 3262.50 HTG');
  perform pg_temp.check(pg_temp.avail(f.art) = 25000000, 'available stays USD 25');
  perform pg_temp.check(pg_temp.bal(f.art, 'pending_withdrawal_micro') = 0, 'nothing pending any more');
  perform pg_temp.check(pg_temp.bal(f.art, 'paid_out_micro') = 25000000, 'paid out USD 25');
  perform pg_temp.check(exists (select 1 from public.notifications where user_id = f.art and title = 'Retrè ou a peye'), 'artist notified');
  perform pg_temp.check(exists (select 1 from public.audit_log where action = 'withdrawal.paid' and entity_id = v_id), 'audited');
  perform pg_temp.as_user(f.art);
  d := public.my_stream_dashboard(30);
  perform pg_temp.check((d -> 'history' -> 0 -> 'payouts' -> 0 ->> 'htg')::numeric = 3262.50, 'the dashboard history shows the HTG amount');
  perform pg_temp.as_user(f.fin, 'aal2');
  v_ok := false;
  begin perform public.admin_withdrawal_action(v_id, 'pay', null, 130, 'AGAIN'); exception when others then v_ok := true; end;
  perform pg_temp.check(v_ok, 'cannot pay twice');
end $$;

-- ---------- 5. reject gives the money back ----------
do $$
declare f record; r jsonb; v_ok boolean := false;
begin
  select * into f from fx;
  r := pg_temp.req(f.art, 20000000);
  perform pg_temp.check(pg_temp.avail(f.art) = 5000000, 'held: USD 5 left');
  perform pg_temp.as_user(f.fin, 'aal2');
  begin perform public.admin_withdrawal_action((r ->> 'id')::uuid, 'reject', '  '); exception when others then v_ok := sqlerrm like '%reason%'; end;
  perform pg_temp.check(v_ok, 'a reason is required to reject');
  perform public.admin_withdrawal_action((r ->> 'id')::uuid, 'reject', 'Wrong number');
  perform pg_temp.check(pg_temp.avail(f.art) = 25000000, 'rejected: USD 25 available again');
  perform pg_temp.check(pg_temp.bal(f.art, 'paid_out_micro') = 25000000, 'paid out unchanged');
end $$;

-- ---------- 6. a failed transfer gives the money back too ----------
do $$
declare f record; r jsonb;
begin
  select * into f from fx;
  r := pg_temp.req(f.art, 20000000);
  perform pg_temp.as_user(f.fin, 'aal2');
  perform public.admin_withdrawal_action((r ->> 'id')::uuid, 'approve');
  perform public.admin_withdrawal_action((r ->> 'id')::uuid, 'fail', 'MonCash error');
  perform pg_temp.check((select status from public.withdrawals where id = (r ->> 'id')::uuid) = 'failed', 'status failed');
  perform pg_temp.check(pg_temp.avail(f.art) = 25000000, 'failed: USD 25 available again');
end $$;

-- ---------- 7. the pause switch ----------
do $$
declare f record; r jsonb; v_ok boolean := false;
begin
  select * into f from fx;
  r := pg_temp.req(f.art, 20000000);                          -- open one before pausing
  perform pg_temp.as_user(f.fin, 'aal2');
  perform public.admin_withdrawal_action((r ->> 'id')::uuid, 'approve');
  update public.payout_settings set payouts_paused = true where id;
  perform pg_temp.check(not (pg_temp.req(f.other, 20000000) ->> 'ok')::boolean, 'no request while paused');
  perform pg_temp.as_user(f.fin, 'aal2');
  begin perform public.admin_withdrawal_action((r ->> 'id')::uuid, 'pay', null, 130, 'P1'); exception when others then v_ok := sqlerrm like '%paused%'; end;
  perform pg_temp.check(v_ok, 'no payment while paused');
  perform public.admin_withdrawal_action((r ->> 'id')::uuid, 'reject', 'paused');
  perform pg_temp.check(pg_temp.avail(f.art) = 25000000, 'rejecting while paused still gives the money back');
  update public.payout_settings set payouts_paused = false where id;
end $$;

-- ---------- 8. the old HTG request is closed ----------
do $$
declare f record; r jsonb;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.art);
  r := public.request_payout('moncash', '50934123456', 1000, '1234');
  perform pg_temp.check(not (r ->> 'ok')::boolean and r ->> 'error' like '%USD%', 'old HTG requests point to the USD page');
end $$;

-- ---------- 9. an artist who deleted the account: cannot be paid, can be rejected ----------
do $$
declare f record; r jsonb; v_id uuid; v_ok boolean := false;
begin
  select * into f from fx;
  perform pg_temp.credit(f.other, 30000000);
  r := pg_temp.req(f.other, 20000000);
  v_id := (r ->> 'id')::uuid;
  perform pg_temp.check(v_id is not null, 'the other artist requested: ' || coalesce(r ->> 'error', ''));
  perform pg_temp.as_user(f.fin, 'aal2');
  perform public.admin_withdrawal_action(v_id, 'approve');
  delete from auth.users where id = f.other;
  begin perform public.admin_withdrawal_action(v_id, 'pay', null, 130, 'X'); exception when others then v_ok := sqlerrm like '%account was deleted%'; end;
  perform pg_temp.check(v_ok, 'a deleted account cannot be paid');
  perform public.admin_withdrawal_action(v_id, 'reject', 'account deleted');
  perform pg_temp.check((select status from public.withdrawals where id = v_id) = 'rejected', 'but it can be rejected');
end $$;

-- ---------- 10. the ledger is still balanced ----------
do $$
begin
  perform pg_temp.check((select coalesce(sum(amount_micro), 0) from public.ledger_entries) = 0, 'all entries sum to 0');
  perform pg_temp.check(not exists (
    select 1 from public.ledger_entries group by group_id having sum(amount_micro) <> 0), 'every group sums to 0');
end $$;

rollback;

select 'ALL PHASE 5B TESTS PASSED' as result;
