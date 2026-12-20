-- =====================================================================
-- TESTS: signup plan choice (Koutè, Atis Starter, Atis Pro)
-- Run in the Supabase SQL Editor AFTER migration 20270101000036.
-- Everything happens inside a transaction that is rolled back: nothing is saved.
-- Success = the last result says 'ALL SIGNUP PLAN TESTS PASSED'.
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

-- p_role: 'artist' = new artist account (pending), 'listener' = approved listener
create function pg_temp.mk_user(p_email text, p_role text) returns uuid language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_user_meta_data, created_at, updated_at)
  values (v, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', p_email, now(),
          jsonb_build_object('display_name', split_part(p_email, '@', 1), 'role', p_role), now(), now());
  return v;
end;
$$;

create function pg_temp.as_user(p_uid uuid, p_aal text default 'aal1') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated', 'aal', p_aal)::text, true);
end;
$$;

create function pg_temp.price(p_code text) returns numeric language sql as $$ select amount_usd from public.plan_quote(p_code) $$;

create temp table fx as
select pg_temp.mk_user('sp-starter@test.local', 'artist')  as starter,
       pg_temp.mk_user('sp-semi@test.local', 'artist')     as semi,
       pg_temp.mk_user('sp-annual@test.local', 'artist')   as annual,
       pg_temp.mk_user('sp-cheat@test.local', 'artist')    as cheat,
       pg_temp.mk_user('sp-fan@test.local', 'listener')    as fan,
       pg_temp.mk_user('sp-admin@test.local', 'listener')  as adm;
update public.profiles set is_admin = true where id = (select adm from fx);
grant all on fx to authenticated;

-- ---------- 1. a new artist signs up with each plan; the price comes from the plans table ----------
do $$
declare f record; r record;
begin
  select * into f from fx;
  perform public.complete_artist_signup(f.starter, '1234', 'moncash', 'T1', 'registration/' || f.starter || '/a.jpg');            -- default = Starter
  perform public.complete_artist_signup(f.semi, '1234', 'moncash', 'T2', 'registration/' || f.semi || '/a.jpg', 'artist_pro_semi');
  perform public.complete_artist_signup(f.annual, '1234', 'natcash', 'T3', 'registration/' || f.annual || '/a.jpg', 'artist_pro_annual');

  select * into r from public.artist_registrations where artist_id = f.starter;
  perform pg_temp.check(r.plan_code = 'artist_starter' and r.amount_usd = pg_temp.price('artist_starter'), 'no plan given = Starter at the Starter price');
  select * into r from public.artist_registrations where artist_id = f.semi;
  perform pg_temp.check(r.plan_code = 'artist_pro_semi' and r.amount_usd = pg_temp.price('artist_pro_semi'),
    'Pro 6 months at its discounted price (got ' || r.amount_usd || ')');
  perform pg_temp.check(r.amount_htg = (select amount_htg from public.plan_quote('artist_pro_semi')), 'the HTG amount comes from the plan too');
end $$;

-- ---------- 2. a listener plan or an unknown code is refused ----------
do $$
declare f record; v_ok boolean;
begin
  select * into f from fx;
  v_ok := false;
  begin
    perform public.complete_artist_signup(f.cheat, '1234', 'moncash', 'T4', 'registration/' || f.cheat || '/a.jpg', 'free_listener');
  exception when others then v_ok := sqlerrm like '%pa disponib%'; end;
  perform pg_temp.check(v_ok, 'the free listener plan cannot be used for an artist signup');
  v_ok := false;
  begin
    perform public.complete_artist_signup(f.cheat, '1234', 'moncash', 'T4', 'registration/' || f.cheat || '/a.jpg', 'artist_gold');
  exception when others then v_ok := true; end;
  perform pg_temp.check(v_ok, 'an unknown plan code is refused');
end $$;

-- ---------- 3. a pending artist writing to the table directly cannot pick the price ----------
do $$
declare f record; r record;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.cheat);
  set local role authenticated;
  insert into public.artist_registrations (artist_id, method, amount_usd, amount_htg, plan_code, proof_path)
  values (f.cheat, 'moncash', 0.01, 1, 'artist_pro_annual', 'registration/' || f.cheat || '/b.jpg');
  reset role;
  select * into r from public.artist_registrations where artist_id = f.cheat;
  perform pg_temp.check(r.amount_usd = pg_temp.price('artist_pro_annual'), 'the browser price (0.01) is replaced by the real plan price (got ' || r.amount_usd || ')');
end $$;

-- ---------- 4. approval starts the chosen plan ----------
do $$
declare f record; p record; s record;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.adm, 'aal2');
  perform public.review_artist_registration(id, true) from public.artist_registrations where artist_id in (f.starter, f.semi, f.annual);

  select * into p from public.profiles where id = f.starter;
  perform pg_temp.check(p.status = 'approved' and p.plan_until > now() + interval '11 months' and p.pro_until is null, 'Starter: 12 months to publish, no Pro');

  select * into p from public.profiles where id = f.semi;
  perform pg_temp.check(p.pro_until between now() + interval '5 months 25 days' and now() + interval '6 months 5 days', 'Pro 6 months: pro_until about 6 months away');
  perform pg_temp.check(p.plan_until >= p.pro_until, 'Pro also lets the artist publish (plan_until)');
  perform pg_temp.check(not p.is_verified, 'Pro 6 months gives no verified badge');
  select * into s from public.subscriptions where user_id = f.semi;
  perform pg_temp.check(s.plan_code = 'artist_pro_semi' and s.status = 'active' and s.source = 'artist_signup' and s.months = 6, 'one active Pro 6-month subscription');
  perform pg_temp.check((select count(*) from public.subscriptions where user_id = f.semi) = 1, 'no extra Starter subscription for a Pro signup');

  select * into p from public.profiles where id = f.annual;
  perform pg_temp.check(p.is_verified and p.verified_source = 'annual_plan', 'Pro 12 months gives the verified badge');
end $$;

-- ---------- 5. a listener who becomes an artist picks a plan too ----------
do $$
declare f record; r record;
begin
  select * into f from fx;
  perform pg_temp.as_user(f.fan);
  perform public.request_artist_upgrade('Fan Atis', '50931112222', 'Pòtoprens', '1234', 'moncash', 'T5',
    'registration/' || f.fan || '/c.jpg', null, 'artist_pro_monthly');
  select * into r from public.artist_registrations where artist_id = f.fan;
  perform pg_temp.check(r.plan_code = 'artist_pro_monthly' and r.amount_usd = pg_temp.price('artist_pro_monthly'), 'listener upgrade with Pro 1 month');
  perform pg_temp.check(not has_function_privilege('anon', 'public.request_artist_upgrade(text, text, text, text, public.donation_method, text, text, text, text)', 'execute'),
    'anon cannot call the upgrade');
end $$;

select 'ALL SIGNUP PLAN TESTS PASSED' as result;
rollback;
