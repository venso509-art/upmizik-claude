-- =====================================================================
-- AVANTAJ PRO: 1 BOOST 24 È GRATIS CHAK MWA
-- Atis Pro a chwazi yon chante (oswa pwofil li), epi boost la aktive TOUSWIT:
-- pa gen peman, pa gen prèv, pa gen apwobasyon admin.
-- Limit: 1 fwa pa mwa (mwa kalandriye, lè Ayiti). Li pa akimile si atis la pa sèvi avè l.
-- =====================================================================

-- Boost gratis yo anrejistre nan menm istwa a, san montan ni prèv
alter table public.boost_purchases
  add column source text not null default 'paid' check (source in ('paid', 'pro_free')),
  alter column method drop not null,
  alter column proof_path drop not null,
  drop constraint boost_purchases_amount_check,
  add constraint boost_purchases_amount_check check (amount >= 0 and (amount > 0 or source = 'pro_free'));

-- Kòmansman mwa a, lè Ayiti
create function public.haiti_month_start(p_at timestamptz default now())
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select date_trunc('month', p_at at time zone 'America/Port-au-Prince') at time zone 'America/Port-au-Prince';
$$;

-- Eta boost gratis la pou atis ki konekte a
create function public.pro_free_boost_status()
returns table (is_pro boolean, available boolean, used_at timestamptz, next_at timestamptz)
language sql
stable
security definer set search_path = ''
as $$
  with me as (
    select coalesce((select p.pro_until > now() from public.profiles p where p.id = auth.uid()), false) as pro
  ), used as (
    select max(b.created_at) as at
    from public.boost_purchases b
    where b.artist_id = auth.uid() and b.source = 'pro_free' and b.created_at >= public.haiti_month_start()
  )
  select me.pro,
         me.pro and used.at is null,
         used.at,
         public.haiti_month_start() + interval '1 month'
  from me, used;
$$;
grant execute on function public.pro_free_boost_status() to authenticated;

-- Atis Pro a pran boost gratis li (24 è)
create function public.claim_pro_free_boost(p_type text, p_target uuid)
returns timestamptz
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_until timestamptz;
  v_label text;
begin
  if v_uid is null then
    raise exception 'Ou dwe konekte';
  end if;
  if not public.is_pro(v_uid) then
    raise exception 'Boost gratis la se pou atis Pro yo sèlman';
  end if;
  if p_type not in ('mizik', 'profil') then
    raise exception 'Chwazi yon chante oswa pwofil ou';
  end if;

  -- Yon sèl pa mwa (verifikasyon an fèt ak yon lock pou 2 klik rapid pa pase)
  perform 1 from public.profiles where id = v_uid for update;
  if exists (select 1 from public.boost_purchases
             where artist_id = v_uid and source = 'pro_free' and created_at >= public.haiti_month_start()) then
    raise exception 'Ou deja sèvi ak boost gratis mwa sa a. Pwochen an disponib premye jou mwa pwochen.';
  end if;

  perform set_config('upmizik.boost_admin', '1', true);
  if p_type = 'mizik' then
    update public.songs
    set is_boosted = true, boost_type = 'mizik',
        boost_expires_at = greatest(coalesce(boost_expires_at, now()), now()) + interval '24 hours'
    where id = p_target and artist_id = v_uid and archived_at is null
    returning boost_expires_at, '« ' || title || ' »' into v_until, v_label;
  else
    update public.profiles
    set is_boosted = true, boost_type = 'profil',
        boost_expires_at = greatest(coalesce(boost_expires_at, now()), now()) + interval '24 hours'
    where id = v_uid
    returning boost_expires_at into v_until;
    v_label := 'pwofil ou';
  end if;
  perform set_config('upmizik.boost_admin', '', true);

  if v_until is null then
    raise exception 'Chante sa a pa egziste oswa se pa pa w';
  end if;

  insert into public.boost_purchases (artist_id, boost_type, target_id, plan_id, amount, duration_days, method,
                                      proof_path, status, starts_at, expires_at, source, reviewed_at)
  values (v_uid, p_type, case when p_type = 'mizik' then p_target else v_uid end, null, 0, 1, null,
          null, 'active', now(), v_until, 'pro_free', now());

  perform public.notify(v_uid, 'account', 'Boost gratis ou an aktif',
    'Boost ' || v_label || ' aktif jiska ' || to_char(v_until at time zone 'America/Port-au-Prince', 'DD/MM/YYYY HH24:MI') || '.',
    case when p_type = 'mizik' then '/chante/' || p_target::text else '/atis/' || v_uid::text end);

  return v_until;
end;
$$;
grant execute on function public.claim_pro_free_boost(text, uuid) to authenticated;
