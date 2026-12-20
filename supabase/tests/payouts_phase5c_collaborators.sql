-- =====================================================================
-- TESTS: payouts phase 5c (collaborator stream payouts)
-- Run in the Supabase SQL Editor AFTER migration 20270101000034.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL PHASE 5C TESTS PASSED'.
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

create function pg_temp.dues(p_uid uuid, p_aal text default 'aal2') returns table (key text, owner_id uuid, owner_name text, name text, roles text, phone text, method text,
                due_micro bigint, splits integer, payable boolean) language plpgsql as $$
begin
  perform pg_temp.as_user(p_uid, p_aal);
  return query select * from public.admin_collaborator_stream_dues();
end;
$$;

create temp table fx as
select pg_temp.mk_user('k-owner@test.local', true) as owner,
       pg_temp.mk_user('k-fin@test.local')         as fin,
       pg_temp.mk_user('k-adm@test.local')         as adm,
       pg_temp.mk_user('k-fan@test.local')         as fan,
       (date_trunc('month', now() at time zone 'America/Port-au-Prince') - interval '1 month')::date as month_b;
alter table fx add column s1 uuid, add column s2 uuid;
update fx set s1 = pg_temp.mk_song(owner, 'One'), s2 = pg_temp.mk_song(owner, 'Two');
update public.profiles set is_admin = true where id in (select fin from fx union all select adm from fx);
insert into public.admin_roles (user_id, role) select fin, 'finance_admin' from fx;
-- the same beatmaker on two songs (50% and 25%), and a singer without a phone on song Two (10%)
insert into public.song_splits (song_id, collaborator_name, collaborator_role, percentage, collaborator_phone, collaborator_method)
select s1, 'Beat Ayiti', 'Beatmaker', 50, '509 3111 2222', 'moncash'::public.donation_method from fx
union all select s2, 'beat ayiti ', 'Producer', 25, '50931112222', 'moncash'::public.donation_method from fx
union all select s2, 'Choriste', 'Vocals', 10, null, null::public.donation_method from fx;
update public.payout_settings set monthly_stream_budget_micro = 100000000, payouts_paused = false, min_withdrawal_micro = 30000 where id;

-- last month: 20 streams on One (64000 -> Beat 32000), 10 on Two (32000 -> Beat 8000, Choriste 3200)
select pg_temp.mk_streams(s1, fan, 20, month_b + 5) from fx;
select pg_temp.mk_streams(s2, fan, 10, month_b + 6) from fx;
select public.post_stream_earnings();

-- ---------- 1. nothing is due before the month is confirmed ----------
do $$
declare f record;
begin
  select * into f from fx;
  perform pg_temp.check(not exists (select 1 from pg_temp.dues(f.fin) d where d.owner_id = f.owner), 'no dues before the close');
  perform pg_temp.as_user(f.fin, 'aal2');
  perform public.confirm_stream_close(f.month_b);
end $$;

-- ---------- 2. one line per person, across songs ----------
do $$
declare f record; d record;
begin
  select * into f from fx;
  select * into d from pg_temp.dues(f.fin) x where x.owner_id = f.owner and x.name ilike 'beat%';
  perform pg_temp.check(d.due_micro = 40000, 'Beat Ayiti is owed 32000 + 8000 = 40000 (got ' || coalesce(d.due_micro::text, 'null') || ')');
  perform pg_temp.check(d.splits = 2 and d.payable, 'one line for 2 songs, payable');
  perform pg_temp.check(d.phone = '509 3111 2222' or d.phone = '50931112222', 'the finance admin sees the phone');
  perform pg_temp.check(d.key ~ '^[0-9a-f]{32}$' and position('3111' in d.key) = 0, 'the key is opaque (no phone digits)');
  select * into d from pg_temp.dues(f.fin) x where x.owner_id = f.owner and x.name = 'Choriste';
  perform pg_temp.check(d.due_micro = 3200 and not d.payable, 'Choriste: 3200, not payable (below minimum, no phone)');
  select * into d from pg_temp.dues(f.adm) x where x.owner_id = f.owner and x.name ilike 'beat%';
  perform pg_temp.check(d.phone like '•••%', 'a plain admin sees a masked phone');
end $$;

-- ---------- 3. permissions and checks ----------
do $$
declare f record; v_key text; v_ok boolean;
begin
  select * into f from fx;
  select key into v_key from pg_temp.dues(f.fin) x where x.owner_id = f.owner and x.name ilike 'beat%';
  perform pg_temp.as_user(f.adm, 'aal2');
  v_ok := false;
  begin perform public.admin_pay_collaborator(v_key, 130, 'R1', 40000); exception when insufficient_privilege then v_ok := true; end;
  perform pg_temp.check(v_ok, 'a plain admin cannot pay');
  perform pg_temp.as_user(f.fin, 'aal2');
  v_ok := false;
  begin perform public.admin_pay_collaborator(v_key, 130, '', 40000); exception when others then v_ok := sqlerrm like '%reference%'; end;
  perform pg_temp.check(v_ok, 'a reference is required');
  v_ok := false;
  begin perform public.admin_pay_collaborator(v_key, 5, 'R1', 40000); exception when others then v_ok := sqlerrm like '%HTG rate%'; end;
  perform pg_temp.check(v_ok, 'a silly rate is refused');
  v_ok := false;
  begin perform public.admin_pay_collaborator((select key from pg_temp.dues(f.fin) x where x.name = 'Choriste' and x.owner_id = f.owner), 130, 'R0', 3200);
  exception when others then v_ok := sqlerrm like '%minimum%' or sqlerrm like '%no phone%'; end;
  perform pg_temp.check(v_ok, 'a line that is not payable is refused');
  perform pg_temp.check(not has_function_privilege('anon', 'public.admin_pay_collaborator(text, numeric, text, bigint)', 'execute'), 'anon cannot pay');
end $$;

-- ---------- 4. pay: the dues go to 0, the ledger stays balanced ----------
do $$
declare f record; v_key text; r jsonb; v_ok boolean := false;
begin
  select * into f from fx;
  select key into v_key from pg_temp.dues(f.fin) x where x.owner_id = f.owner and x.name ilike 'beat%';
  perform pg_temp.as_user(f.fin, 'aal2');
  v_ok := false;
  begin perform public.admin_pay_collaborator(v_key, 130, 'MC-777', 39999); exception when others then v_ok := sqlerrm like '%amount due changed%'; end;
  perform pg_temp.check(v_ok, 'a stale amount is refused');
  v_ok := false;
  r := public.admin_pay_collaborator(v_key, 130, 'MC-777', 40000);
  perform pg_temp.check((r ->> 'amount_micro')::bigint = 40000 and (r ->> 'amount_htg')::numeric = 5.20, 'paid 40000 micro = 5.20 HTG at 130');
  perform pg_temp.check(not exists (select 1 from pg_temp.dues(f.fin) x where x.owner_id = f.owner and x.name ilike 'beat%'), 'Beat Ayiti owes nothing now');
  perform pg_temp.check(exists (select 1 from pg_temp.dues(f.fin) x where x.owner_id = f.owner and x.name = 'Choriste'), 'Choriste is still owed');
  perform pg_temp.check(exists (select 1 from public.notifications where user_id = f.owner and title = 'Kolaboratè ou a resevwa pa l'), 'the owner is notified');
  perform pg_temp.check(exists (select 1 from public.admin_collaborator_stream_payouts(10) p where p.reference = 'MC-777' and p.amount_micro = 40000), 'listed in the payout history');
  perform pg_temp.as_user(f.fin, 'aal2');
  begin perform public.admin_pay_collaborator(v_key, 130, 'MC-777', 40000); exception when others then v_ok := true; end;
  perform pg_temp.check(v_ok, 'cannot be paid twice');
end $$;

-- ---------- 5. the ledger is still balanced ----------
do $$
begin
  perform pg_temp.check((select coalesce(sum(amount_micro), 0) from public.ledger_entries) = 0, 'all entries sum to 0');
  perform pg_temp.check(not exists (
    select 1 from public.ledger_entries group by group_id having sum(amount_micro) <> 0), 'every group sums to 0');
end $$;

rollback;

select 'ALL PHASE 5C TESTS PASSED' as result;
