-- =====================================================================
-- ENSKRIPSYON: moun nan chwazi plan li (Koutè, Atis Starter oswa Atis Pro)
--  * artist_registrations sonje ki plan atis la chwazi (plan_code).
--  * Pri a soti nan tab plans la (plan_quote), pa janm nan navigatè a:
--    yon trigger mete montan an sou chak nouvo demann.
--  * Lè admin apwouve demann nan, abònman plan sa a kòmanse (Starter 12 mwa,
--    oswa Pro 1, 6 ak 12 mwa ak badj verifye). Pa gen Starter an plis pou Pro.
-- =====================================================================

alter table public.artist_registrations
  add column if not exists plan_code text not null default 'artist_starter' references public.plans (code);

-- 1. Pri a: toujou pri plan an jodi a (pwoteje fòm ki ekri dirèk nan tab la tou)
create or replace function public.artist_registration_price()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  v_usd numeric;
  v_htg numeric;
begin
  select q.amount_usd, q.amount_htg into v_usd, v_htg
  from public.plan_quote(new.plan_code) q
  where q.family in ('artist_starter', 'artist_pro');
  if v_usd is null then
    raise exception 'Plan sa a pa disponib pou enskripsyon atis';
  end if;
  new.amount_usd := v_usd;
  new.amount_htg := v_htg;
  return new;
end;
$$;

drop trigger if exists artist_registrations_price on public.artist_registrations;
create trigger artist_registrations_price before insert on public.artist_registrations
  for each row execute function public.artist_registration_price();

-- 2. Nouvo atis (poko konekte): + plan an
drop function if exists public.complete_artist_signup(uuid, text, public.donation_method, text, text);

create function public.complete_artist_signup(
  p_user_id         uuid,
  p_pin             text,
  p_method          public.donation_method,
  p_transaction_ref text,
  p_proof_path      text,
  p_plan_code       text default 'artist_starter'
)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles
    where id = p_user_id and role = 'artist' and status = 'pending' and created_at > now() - interval '1 hour'
  ) then
    raise exception 'Kont sa a pa kapab fini enskripsyon sa a';
  end if;
  if exists (select 1 from public.artist_registrations where artist_id = p_user_id) then
    raise exception 'Kont sa a deja voye yon prèv peman';
  end if;
  if p_proof_path not like 'registration/' || p_user_id::text || '/%' then
    raise exception 'Foto prèv la pa nan bon folder la';
  end if;
  if p_pin !~ '^\d{4,6}$' then
    raise exception 'PIN nan dwe gen 4 a 6 chif';
  end if;

  insert into public.artist_private (user_id, pin_hash)
  values (p_user_id, extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (user_id) do update set pin_hash = excluded.pin_hash, updated_at = now();

  -- montan an: trigger artist_registrations_price
  insert into public.artist_registrations (artist_id, method, plan_code, transaction_ref, proof_path)
  values (p_user_id, p_method, coalesce(nullif(trim(p_plan_code), ''), 'artist_starter'),
          nullif(trim(p_transaction_ref), ''), p_proof_path);
end;
$$;

grant execute on function public.complete_artist_signup(uuid, text, public.donation_method, text, text, text) to anon, authenticated;

-- 3. Koutè ki vin atis: + plan an
drop function if exists public.request_artist_upgrade(text, text, text, text, public.donation_method, text, text, text);

create function public.request_artist_upgrade(
  p_display_name    text,
  p_phone           text,
  p_location        text,
  p_pin             text,
  p_method          public.donation_method,
  p_transaction_ref text,
  p_proof_path      text,
  p_referral        text default null,
  p_plan_code       text default 'artist_starter'
)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_name   text := nullif(trim(coalesce(p_display_name, '')), '');
  v_member uuid;
begin
  if v_uid is null then
    raise exception 'Ou dwe konekte';
  end if;
  if not exists (select 1 from public.profiles
                 where id = v_uid and role = 'listener' and status = 'approved' and archived_at is null) then
    raise exception 'Se kont koutè yo sèlman ki ka fè demann sa a';
  end if;
  if exists (select 1 from public.artist_registrations where artist_id = v_uid and status = 'pending') then
    raise exception 'Ou gen yon demann atis k ap tann deja. Ekip UpMizik la ap verifye l byento.';
  end if;
  if v_name is not null and char_length(v_name) not between 2 and 80 then
    raise exception 'Non atis la dwe gen 2 a 80 karaktè';
  end if;
  if char_length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 8 or char_length(trim(p_phone)) > 20 then
    raise exception 'Mete yon nimewo telefòn/WhatsApp valid';
  end if;
  if p_pin !~ '^\d{4,6}$' then
    raise exception 'PIN nan dwe gen 4 a 6 chif';
  end if;
  if p_proof_path is null or p_proof_path not like 'registration/' || v_uid::text || '/%' then
    raise exception 'Foto prèv la pa nan bon folder la';
  end if;

  -- Pseudo manm nan (si l bay youn): li dwe egziste, epi li pa ka pwòp pseudo pa l
  if nullif(trim(coalesce(p_referral, '')), '') is not null then
    v_member := public.member_by_code(p_referral);
    if v_member is null then
      raise exception 'Nou pa jwenn pseudo manm sa a. Tcheke l, oswa kite bwat la vid.';
    end if;
    if exists (select 1 from public.members where id = v_member and user_id = v_uid) then
      raise exception 'Ou pa ka itilize pwòp pseudo ou.';
    end if;
  end if;

  perform set_config('upmizik.referral_set', '1', true);
  update public.profiles
  set display_name = coalesce(v_name, display_name),
      location = coalesce(left(nullif(trim(coalesce(p_location, '')), ''), 100), location),
      referred_by_member_id = coalesce(referred_by_member_id, v_member)
  where id = v_uid;
  perform set_config('upmizik.referral_set', '', true);

  insert into public.artist_private (user_id, phone, pin_hash)
  values (v_uid, trim(p_phone), extensions.crypt(p_pin, extensions.gen_salt('bf')))
  on conflict (user_id) do update set phone = excluded.phone, pin_hash = excluded.pin_hash, updated_at = now();

  -- montan an: trigger artist_registrations_price. Admin yo resevwa notifikasyon an (trigger artist_registrations_alert_admins)
  insert into public.artist_registrations (artist_id, method, plan_code, transaction_ref, proof_path)
  values (v_uid, p_method, coalesce(nullif(trim(p_plan_code), ''), 'artist_starter'),
          nullif(trim(coalesce(p_transaction_ref, '')), ''), p_proof_path);
end;
$$;

revoke execute on function public.request_artist_upgrade(text, text, text, text, public.donation_method, text, text, text, text) from public, anon;
grant execute on function public.request_artist_upgrade(text, text, text, text, public.donation_method, text, text, text, text) to authenticated;

-- 4. Apwobasyon: abònman plan atis la chwazi a kòmanse (non trigger la rete menm jan an)
create or replace function public.registration_starts_starter()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  v_id   uuid;
  v_rate numeric;
  pl     public.plans;
begin
  if new.status = 'verified' and old.status is distinct from 'verified' then
    select htg_per_usd into v_rate from public.settings where id;
    select * into pl from public.plans where code = new.plan_code;
    insert into public.subscriptions (user_id, plan_code, months, list_price_usd, discount_percent, amount_usd, amount_htg,
                                      exchange_rate, method, transaction_ref, proof_path, source, reviewed_by, reviewed_at)
    values (new.artist_id, pl.code, pl.months, pl.list_price_usd, pl.discount_percent, new.amount_usd, new.amount_htg,
            v_rate, new.method, new.transaction_ref, new.proof_path, 'artist_signup', new.reviewed_by, now())
    returning id into v_id;
    perform public.activate_subscription(v_id);
  end if;
  return new;
end;
$$;
