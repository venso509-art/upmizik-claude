-- =====================================================================
-- PLAN ABÒNMAN UPMIZIK (3 nivo)
--   1. Koutè Gratis   (free_listener)   $0
--   2. Atis Starter   (artist_starter)  $12.99 / ane
--   3. Atis Pro       $4.99 / mwa, ak 3 fason pou peye:
--        artist_pro_monthly   1 mwa  $4.99
--        artist_pro_semi      6 mwa  $29.94 - 15% = $25.45
--        artist_pro_annual   12 mwa  $59.88  + badj verifye ✓ otomatik
--
-- Règ yo:
--   * Pri yo kalkile SÈLMAN nan baz done a (plan_quote). Navigatè a pa janm voye yon pri.
--   * Peman yo manyèl (MonCash/NatCash + foto prèv): yon admin apwouve chak abònman.
--   * profiles.plan_until = jiska ki lè atis la ka pibliye mizik (Starter OSWA Pro).
--   * profiles.pro_until  = avantaj Pro yo (deja egziste: badj PRO, abone, chante an vedèt...).
--   * Badj ✓ ki soti nan plan anyèl la (verified_source = 'annual_plan') retire otomatikman lè
--     plan an fini. Badj admin bay alamen (manual_admin) pa janm retire otomatikman.
--   * Ansyen sistèm nan ranplase: frè enskripsyon = pri Starter, frè $0.99/mwa = 0.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. PLAN YO
-- ---------------------------------------------------------------------
create table public.plans (
  code                  text primary key check (code ~ '^[a-z_]{3,40}$'),
  family                text not null check (family in ('listener', 'artist_starter', 'artist_pro')),
  name                  text not null check (char_length(name) between 2 and 60),
  billing_cycle         text not null check (billing_cycle in ('free', 'monthly', 'semi_annual', 'annual', 'yearly')),
  months                integer not null check (months between 0 and 60),
  list_price_usd        numeric(10, 2) not null check (list_price_usd >= 0),   -- pri anvan rabè (pou tout peryòd la)
  discount_percent      numeric(5, 2) not null default 0 check (discount_percent between 0 and 90),
  grants_verified_badge boolean not null default false,
  features              jsonb not null default '[]'::jsonb,                    -- lis tèks (Kreyòl) pou paj Plan yo
  sort                  integer not null default 0,
  is_active             boolean not null default true,
  updated_at            timestamptz not null default now()
);

alter table public.plans enable row level security;
create policy "Tout moun wè plan yo" on public.plans for select using (true);
create policy "Admin chanje plan yo" on public.plans for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

insert into public.plans (code, family, name, billing_cycle, months, list_price_usd, discount_percent, grants_verified_badge, sort, features) values
  ('free_listener', 'listener', 'Koutè', 'free', 0, 0, 0, false, 1,
   '["Koute tout mizik yo gratis", "Dekouvri atis ayisyen", "Abone nan atis ou renmen", "Sipòte atis yo ak MonCash ak NatCash", "Voye kado pandan live yo"]'),
  ('artist_starter', 'artist_starter', 'Atis Starter', 'yearly', 12, 12.99, 0, false, 2,
   '["Pibliye chante san limit", "Paj atis pa w", "Estatistik ekout ak don", "Resevwa don: 85% pou ou", "Retire lajan ou sou MonCash ak NatCash"]'),
  ('artist_pro_monthly', 'artist_pro', 'Atis Pro', 'monthly', 1, 4.99, 0, false, 3,
   '["Tout sa ki nan Starter", "Badj PRO sou pwofil ou", "Fanatik yo ka abone nan ou", "Chante an vedèt sou paj ou", "Estatistik avanse", "Plis pòs ak stati chak jou", "Fichye odyo jiska 100 MB"]'),
  ('artist_pro_semi', 'artist_pro', 'Atis Pro', 'semi_annual', 6, 29.94, 15, false, 4, '[]'),
  ('artist_pro_annual', 'artist_pro', 'Atis Pro', 'annual', 12, 59.88, 0, true, 5, '[]');

-- Pri final yon plan: kalkile isit la sèlman
create function public.plan_quote(p_code text)
returns table (
  code text, family text, name text, billing_cycle text, months integer,
  list_price_usd numeric, discount_percent numeric, amount_usd numeric, amount_htg numeric,
  savings_usd numeric, grants_verified_badge boolean
)
language sql
stable
security definer set search_path = ''
as $$
  select p.code, p.family, p.name, p.billing_cycle, p.months, p.list_price_usd, p.discount_percent,
         round(p.list_price_usd * (1 - p.discount_percent / 100), 2),
         round(round(p.list_price_usd * (1 - p.discount_percent / 100), 2) * s.htg_per_usd, 2),
         p.list_price_usd - round(p.list_price_usd * (1 - p.discount_percent / 100), 2),
         p.grants_verified_badge
  from public.plans p
  cross join public.settings s
  where p.code = p_code and p.is_active and s.id;
$$;
grant execute on function public.plan_quote(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. PWOFIL: plan atis la ak sous badj verifye a
-- ---------------------------------------------------------------------
alter table public.profiles
  add column plan_until      timestamptz,
  add column verified_source text not null default 'none' check (verified_source in ('none', 'manual_admin', 'annual_plan')),
  add column verified_at     timestamptz;

-- Kolòn piblik yo (règ: chak nouvo kolòn profiles bezwen grant sa a)
grant select (plan_until, verified_source, verified_at) on public.profiles to anon, authenticated;

-- Pèsonn pa ka chanje kolòn sa yo depi sit la (sèlman fonksyon admin yo)
create function public.profiles_plan_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and (new.plan_until is distinct from old.plan_until
          or new.verified_source is distinct from old.verified_source
          or new.verified_at is distinct from old.verified_at) then
    raise exception 'Ou pa ka chanje plan ou oswa badj verifye a konsa';
  end if;
  return new;
end;
$$;

create trigger profiles_plan_guard
  before update on public.profiles
  for each row execute function public.profiles_plan_guard();

-- Kont ki deja verifye yo: se admin ki te bay badj la
update public.profiles set verified_source = 'manual_admin', verified_at = now() where is_verified;

-- Atis ki deja apwouve yo: yo te peye frè enskripsyon an, yo jwenn Starter
-- jiska 12 mwa apre apwobasyon yo (omwen 3 mwa apati jodi a), oswa jiska fen Pro yo si li pi long.
update public.profiles
set plan_until = greatest(
  coalesce(approved_at, created_at) + interval '12 months',
  now() + interval '3 months',
  coalesce(pro_until, '-infinity'::timestamptz)
)
where role = 'artist' and status = 'approved';

-- Admin: badj verifye alamen (ranplase ansyen fonksyon an)
create or replace function public.set_artist_verified(p_artist_id uuid, p_verified boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Se sèlman admin ki ka verifye yon kont';
  end if;
  update public.profiles
  set is_verified = p_verified,
      verified_source = case when p_verified then 'manual_admin' else 'none' end,
      verified_at = case when p_verified then now() end
  where id = p_artist_id and role = 'artist';
end;
$$;

-- ---------------------------------------------------------------------
-- 3. ABÒNMAN YO
-- ---------------------------------------------------------------------
create table public.subscriptions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles (id) on delete cascade,
  plan_code        text not null references public.plans (code),
  status           text not null default 'pending' check (status in ('pending', 'active', 'rejected', 'canceled', 'expired')),
  months           integer not null check (months > 0),
  list_price_usd   numeric(10, 2) not null,
  discount_percent numeric(5, 2) not null default 0,
  amount_usd       numeric(10, 2) not null check (amount_usd >= 0),
  amount_htg       numeric(12, 2) not null check (amount_htg >= 0),
  exchange_rate    numeric(10, 2) not null,
  method           public.donation_method,
  transaction_ref  text check (char_length(transaction_ref) <= 100),
  proof_path       text,
  source           text not null default 'checkout' check (source in ('checkout', 'artist_signup', 'admin')),
  starts_at        timestamptz,
  expires_at       timestamptz,
  admin_note       text check (char_length(admin_note) <= 500),
  reviewed_by      uuid references public.profiles (id) on delete set null,
  reviewed_at      timestamptz,
  created_at       timestamptz not null default now(),
  check (proof_path is null or proof_path like 'plan/' || user_id::text || '/%' or proof_path like 'registration/' || user_id::text || '/%')
);

create index subscriptions_user_idx on public.subscriptions (user_id, created_at desc);
create index subscriptions_status_idx on public.subscriptions (status, created_at desc);

alter table public.subscriptions enable row level security;
-- Pa gen insert/update dirèk: tout bagay pase nan fonksyon yo anba a
create policy "Moun nan wè abònman pa l, admin wè tout" on public.subscriptions for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Foto prèv peman plan: bucket prive "donation-proofs", folder plan/<id moun nan>/
create policy "Atis voye prèv peman plan"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'donation-proofs'
    and (storage.foldername(name))[1] = 'plan'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

-- ---------------------------------------------------------------------
-- 4. ATIS LA MANDE YON PLAN (peman an ap tann apwobasyon admin)
-- ---------------------------------------------------------------------
create function public.request_subscription(p_plan_code text, p_method public.donation_method, p_transaction_ref text, p_proof_path text)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  q     record;
  v_id  uuid;
  v_rate numeric;
begin
  if v_uid is null then
    raise exception 'Ou dwe konekte';
  end if;
  select * into q from public.plan_quote(p_plan_code);
  if not found or q.family = 'listener' then
    raise exception 'Plan sa a pa egziste';
  end if;
  if not exists (select 1 from public.profiles
                 where id = v_uid and role = 'artist' and status = 'approved' and archived_at is null) then
    raise exception 'Se atis ki apwouve yo sèlman ki ka chwazi plan sa a';
  end if;
  if p_proof_path is null or p_proof_path not like 'plan/' || v_uid::text || '/%' then
    raise exception 'Foto prèv la pa valid';
  end if;
  if exists (select 1 from public.subscriptions where user_id = v_uid and status = 'pending') then
    raise exception 'Ou gen yon peman k ap tann deja. Ekip la ap verifye l byento.';
  end if;

  select htg_per_usd into v_rate from public.settings where id;

  insert into public.subscriptions (user_id, plan_code, months, list_price_usd, discount_percent, amount_usd, amount_htg,
                                    exchange_rate, method, transaction_ref, proof_path, source)
  values (v_uid, q.code, q.months, q.list_price_usd, q.discount_percent, q.amount_usd, q.amount_htg,
          v_rate, p_method, nullif(trim(coalesce(p_transaction_ref, '')), ''), p_proof_path, 'checkout')
  returning id into v_id;

  perform public.notify(v_uid, 'account', 'Peman plan ou an resevwa',
    'Mèsi! Ekip UpMizik la ap verifye peman an. Plan ou ap aktive depi yo valide l.', '/dashboard/plan');
  perform public.notify(p.id, 'account', 'Nouvo peman plan',
    'Yon atis voye prèv peman pou ' || q.name || ' (' || q.months || ' mwa). Verifye l.', '/admin/abonman')
  from public.profiles p where p.is_admin;

  return v_id;
end;
$$;
grant execute on function public.request_subscription(text, public.donation_method, text, text) to authenticated;

-- Aktive yon abònman (sèvi pou apwobasyon admin ak pou enskripsyon atis)
create function public.activate_subscription(p_id uuid)
returns timestamptz
language plpgsql
security definer set search_path = ''
as $$
declare
  s     public.subscriptions;
  pl    public.plans;
  pr    public.profiles;
  v_start timestamptz;
  v_until timestamptz;
begin
  select * into s from public.subscriptions where id = p_id for update;
  select * into pl from public.plans where code = s.plan_code;
  select * into pr from public.profiles where id = s.user_id for update;

  if pl.family = 'artist_pro' then
    v_start := greatest(now(), coalesce(pr.pro_until, now()));
  else
    v_start := greatest(now(), coalesce(pr.plan_until, now()));
  end if;
  v_until := v_start + make_interval(months => s.months);

  update public.subscriptions
  set status = 'active', starts_at = v_start, expires_at = v_until
  where id = s.id;

  update public.profiles
  set plan_until = greatest(coalesce(plan_until, now()), v_until),
      pro_until = case when pl.family = 'artist_pro' then v_until else pro_until end,
      is_verified = case when pl.grants_verified_badge then true else is_verified end,
      verified_source = case when pl.grants_verified_badge and verified_source <> 'manual_admin' then 'annual_plan' else verified_source end,
      verified_at = case when pl.grants_verified_badge and not is_verified then now() else verified_at end
  where id = s.user_id;

  return v_until;
end;
$$;
revoke execute on function public.activate_subscription(uuid) from public, anon, authenticated;

-- Admin: apwouve oswa rejte yon peman
create function public.decide_subscription(p_id uuid, p_action text, p_note text default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  s      public.subscriptions;
  pl     public.plans;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_until timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Se admin sèlman';
  end if;
  select * into s from public.subscriptions where id = p_id for update;
  if not found then
    raise exception 'Abònman sa a pa egziste';
  end if;
  if s.status <> 'pending' then
    raise exception 'Se sèlman yon peman k ap tann ki ka trete';
  end if;
  select * into pl from public.plans where code = s.plan_code;

  if p_action = 'approve' then
    v_until := public.activate_subscription(s.id);
    update public.subscriptions set admin_note = v_note, reviewed_at = now(), reviewed_by = auth.uid() where id = s.id;
    perform public.notify(s.user_id, 'account', 'Plan ' || pl.name || ' ou aktif',
      'Ekip UpMizik la valide peman ou. Plan ou aktif jiska ' || to_char(v_until, 'DD/MM/YYYY') || '.'
      || case when pl.grants_verified_badge then ' Badj verifye a parèt sou pwofil ou.' else '' end, '/dashboard/plan');
  elsif p_action = 'reject' then
    if v_note is null then
      raise exception 'Ou dwe bay yon rezon pou rejte l';
    end if;
    update public.subscriptions
    set status = 'rejected', admin_note = v_note, reviewed_at = now(), reviewed_by = auth.uid()
    where id = s.id;
    perform public.notify(s.user_id, 'account', 'Peman plan ou pa aksepte', v_note, '/dashboard/plan');
  else
    raise exception 'Aksyon an pa valid';
  end if;
end;
$$;
grant execute on function public.decide_subscription(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. ENSKRIPSYON ATIS: prèv frè a = premye ane Starter
-- Lè admin apwouve enskripsyon an, yon abònman Starter 12 mwa kreye otomatikman.
-- ---------------------------------------------------------------------
create function public.registration_starts_starter()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_rate numeric;
begin
  if new.status = 'verified' and old.status is distinct from 'verified' then
    select htg_per_usd into v_rate from public.settings where id;
    insert into public.subscriptions (user_id, plan_code, months, list_price_usd, discount_percent, amount_usd, amount_htg,
                                      exchange_rate, method, transaction_ref, proof_path, source, reviewed_by, reviewed_at)
    values (new.artist_id, 'artist_starter', 12, new.amount_usd, 0, new.amount_usd, new.amount_htg,
            v_rate, new.method, new.transaction_ref, new.proof_path, 'artist_signup', new.reviewed_by, now())
    returning id into v_id;
    perform public.activate_subscription(v_id);
  end if;
  return new;
end;
$$;

create trigger artist_registrations_start_starter
  after update of status on public.artist_registrations
  for each row execute function public.registration_starts_starter();

-- Ansyen frè yo: frè enskripsyon = pri Starter, pa gen frè chak mwa ankò
update public.settings set registration_fee_usd = 12.99, monthly_fee_usd = 0 where id;

-- ---------------------------------------------------------------------
-- 6. PIBLIYE MIZIK: fòk plan atis la aktif (admin toujou ka)
-- ---------------------------------------------------------------------
create function public.can_upload_tracks(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = p_user and role = 'artist' and status = 'approved' and coalesce(plan_until > now(), false)
  );
$$;
grant execute on function public.can_upload_tracks(uuid) to authenticated;

create function public.has_pro_analytics(p_user uuid)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = p_user and coalesce(pro_until > now(), false));
$$;
grant execute on function public.has_pro_analytics(uuid) to authenticated;

create function public.songs_plan_guard()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() and not public.can_upload_tracks(new.artist_id) then
    raise exception 'Plan atis ou fini. Renouvle l nan Espas atis → Plan mwen pou w ka pibliye ankò.';
  end if;
  return new;
end;
$$;

create trigger songs_plan_guard
  before insert on public.songs
  for each row execute function public.songs_plan_guard();

-- ---------------------------------------------------------------------
-- 7. EKSPIRASYON: abònman ki fini, ak badj ✓ plan anyèl la
-- Li kouri chak èdtan si pg_cron aktive, epi chak fwa yon admin louvri paj Abònman yo.
-- ---------------------------------------------------------------------
create function public.expire_subscriptions()
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  n integer;
begin
  update public.subscriptions set status = 'expired'
  where status = 'active' and expires_at < now();
  get diagnostics n = row_count;

  update public.profiles p
  set is_verified = false, verified_source = 'none', verified_at = null
  where p.verified_source = 'annual_plan'
    and not exists (
      select 1 from public.subscriptions s
      join public.plans pl on pl.code = s.plan_code
      where s.user_id = p.id and s.status = 'active' and pl.grants_verified_badge and s.expires_at > now()
    );
  return n;
end;
$$;
grant execute on function public.expire_subscriptions() to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('upmizik-expire-plans', '7 * * * *', 'select public.expire_subscriptions()');
  end if;
end;
$$;
