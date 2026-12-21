-- =====================================================================
-- ARTIST CONTEST (konkou chak mwa pou atis yo)
--  * Chak mwa (1ye → dènye jou, lè Ayiti), yon atis apwouve ka antre GRATIS ak 1 chante.
--    Pa menm chante ak mwa pase a. Chante a fèmen pou tout mwa a.
--  * Se sèlman don fanatik yo fè ak bouton konkou a ki konte (donations.contest_entry_id).
--    Kont atis la pa ka voye don konkou pou tèt li. Pa gen limit pou fanatik yo.
--  * Lè mwa a fini, konkou a kanpe POUKONT LI: don konkou pa ka fèt ankò pou mwa sa a,
--    chante yo retounen nòmal. Yon travay otomatik (chak èdtan) "fèmen" mwa a:
--      - kou pa gen don konkou "pending" ankò pou mwa a, oswa 7 jou apre fen mwa a;
--      - total don konkou VALIDE yo (an dola) deside rekonpans lan:
--          $50 – $99.99 → 2 jou Boost sou chante konkou a
--          $100 +       → 7 jou Boost + bonis 5 % (atis la jwenn 90 % olye 85 %,
--                          UpMizik pran 10 % sèlman sou tout lajan konkou mwa a)
--  * Bonis la ale nan liv kont lan (ledger) kòm "contest_bonus", disponib touswit.
--    Li ale bay pwopriyetè chante a sèlman.
-- =====================================================================

-- ---------- 1. Antre yo ----------
create table if not exists public.artist_contest_entries (
  id              uuid primary key default gen_random_uuid(),
  month           date not null check (extract(day from month) = 1),   -- premye jou mwa a (lè Ayiti)
  artist_id       uuid not null references public.profiles (id) on delete cascade,
  song_id         uuid references public.songs (id) on delete set null,
  created_at      timestamptz not null default now(),
  -- Rezilta (ranpli lè mwa a fèmen)
  finalized_at    timestamptz,
  final_total_usd numeric(12, 2),
  final_donations integer,
  tier            smallint check (tier between 0 and 2),   -- 0 = anyen, 1 = $50 (2 jou), 2 = $100 (7 jou + 5 %)
  bonus_micro     bigint,
  boost_until     timestamptz,
  unique (month, artist_id)
);
create index if not exists artist_contest_entries_song_idx on public.artist_contest_entries (song_id, month);

alter table public.artist_contest_entries enable row level security;
-- Lis antre yo piblik (non atis, chante, rezilta). Pa gen insert/update dirèk: se fonksyon yo sèlman.
drop policy if exists "Tout moun wè antre konkou yo" on public.artist_contest_entries;
create policy "Tout moun wè antre konkou yo" on public.artist_contest_entries for select using (true);

-- Mwa konkou a kounye a (premye jou, lè Ayiti)
create or replace function public.contest_current_month()
returns date
language sql
stable
set search_path = ''
as $$
  select (date_trunc('month', now() at time zone 'America/Port-au-Prince'))::date;
$$;
grant execute on function public.contest_current_month() to anon, authenticated;

-- ---------- 2. Don konkou yo ----------
alter table public.donations
  add column if not exists contest_entry_id uuid references public.artist_contest_entries (id) on delete set null;
create index if not exists donations_contest_entry_idx on public.donations (contest_entry_id) where contest_entry_id is not null;

-- Verifikasyon anvan yon don konkou antre (fanatik yo pa ka triche ak kolòn nan)
create or replace function public.donations_contest_guard()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  e public.artist_contest_entries%rowtype;
begin
  if tg_op = 'UPDATE' then
    -- Yon don pa ka chanje konkou apre li fin voye (sèl chanjman ki pase: vin null, lè yon antre efase)
    if new.contest_entry_id is not null and new.contest_entry_id is distinct from old.contest_entry_id then
      new.contest_entry_id := old.contest_entry_id;
    end if;
    return new;
  end if;
  if new.contest_entry_id is null then
    return new;
  end if;
  select * into e from public.artist_contest_entries where id = new.contest_entry_id;
  if e.id is null or e.artist_id <> new.artist_id then
    raise exception 'Konkou sa a pa egziste pou atis sa a';
  end if;
  if e.month <> public.contest_current_month() then
    raise exception 'Artist Contest mwa sa a fini. Ou ka toujou voye yon don nòmal.';
  end if;
  if e.song_id is null or not exists (select 1 from public.songs s where s.id = e.song_id and s.archived_at is null) then
    raise exception 'Chante konkou a pa disponib ankò';
  end if;
  if auth.uid() is not null and auth.uid() = new.artist_id then
    raise exception 'Ou pa ka sipòte pwòp tèt ou nan Artist Contest la';
  end if;
  new.song_id := e.song_id;
  return new;
end;
$$;

drop trigger if exists donations_contest_guard on public.donations;
create trigger donations_contest_guard before insert or update on public.donations
  for each row execute function public.donations_contest_guard();

-- ---------- 3. Atis la antre nan konkou mwa a ----------
create or replace function public.contest_join(p_song uuid)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_month date := public.contest_current_month();
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'Ou dwe konekte';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid and role = 'artist' and status = 'approved') then
    raise exception 'Se atis ki gen kont apwouve sèlman ki ka antre nan Artist Contest la';
  end if;
  if not exists (select 1 from public.songs where id = p_song and artist_id = v_uid and archived_at is null) then
    raise exception 'Chante sa a pa egziste oswa se pa pa w';
  end if;
  if exists (select 1 from public.artist_contest_entries
             where artist_id = v_uid and song_id = p_song and month = (v_month - interval '1 month')::date) then
    raise exception 'Ou te deja patisipe ak chante sa a mwa pase. Chwazi yon lòt chante (ou ka tounen avè l pita).';
  end if;
  -- Chante a fèmen pou tout mwa a, SOF si chante konkou a efase oswa achive: lè sa a atis la ka chwazi yon lòt
  insert into public.artist_contest_entries as x (month, artist_id, song_id)
  values (v_month, v_uid, p_song)
  on conflict (month, artist_id) do update set song_id = excluded.song_id
    where x.song_id is null
       or not exists (select 1 from public.songs s where s.id = x.song_id and s.archived_at is null)
  returning id into v_id;
  if v_id is null then
    raise exception 'Ou deja nan Artist Contest mwa sa a. Chante a pa ka chanje jiska fen mwa a.';
  end if;
  return v_id;
end;
$$;
revoke execute on function public.contest_join(uuid) from public, anon;
grant execute on function public.contest_join(uuid) to authenticated;

-- ---------- 4. Klasman piblik ----------
-- Total = don konkou VALIDE yo; "pending" pa konte. Pa gen non ni kontak moun ki voye yo.
create or replace function public.contest_leaderboard(p_month date default null)
returns table (
  entry_id     uuid,
  artist_id    uuid,
  artist_name  text,
  avatar_url   text,
  is_verified  boolean,
  song_id      uuid,
  song_title   text,
  total_usd    numeric,
  donations    integer,
  finalized    boolean,
  tier         smallint
)
language sql
stable
security definer set search_path = ''
as $$
  select e.id, e.artist_id, p.display_name, p.avatar_url, p.is_verified,
         e.song_id, s.title,
         coalesce(e.final_total_usd, (select coalesce(sum(d.amount_usd), 0) from public.donations d
                                      where d.contest_entry_id = e.id and d.status = 'verified')),
         coalesce(e.final_donations, (select count(*)::int from public.donations d
                                      where d.contest_entry_id = e.id and d.status = 'verified')),
         e.finalized_at is not null,
         e.tier
  from public.artist_contest_entries e
  join public.profiles p on p.id = e.artist_id
  left join public.songs s on s.id = e.song_id
  where e.month = coalesce(p_month, public.contest_current_month())
    and p.status = 'approved'
  order by 8 desc, e.created_at;
$$;
grant execute on function public.contest_leaderboard(date) to anon, authenticated;

-- Antre konkou aktif yon atis (pou bouton "Sipòte" sou paj atis la / chante a)
create or replace function public.contest_active_entry(p_artist uuid)
returns table (entry_id uuid, song_id uuid, total_usd numeric)
language sql
stable
security definer set search_path = ''
as $$
  select e.id, e.song_id,
         (select coalesce(sum(d.amount_usd), 0) from public.donations d where d.contest_entry_id = e.id and d.status = 'verified')
  from public.artist_contest_entries e
  where e.artist_id = p_artist and e.month = public.contest_current_month() and e.song_id is not null;
$$;
grant execute on function public.contest_active_entry(uuid) to anon, authenticated;

-- Eta konkou a pou atis ki konekte a (dashboard)
create or replace function public.my_contest_status()
returns table (
  month            date,
  entry_id         uuid,
  song_id          uuid,
  verified_usd     numeric,
  pending_usd      numeric,
  donations        integer,
  last_month_song  uuid,
  last_tier        smallint,
  last_total_usd   numeric
)
language sql
stable
security definer set search_path = ''
as $$
  with cur as (
    select * from public.artist_contest_entries
    where artist_id = auth.uid() and month = public.contest_current_month()
  ), prev as (
    select * from public.artist_contest_entries
    where artist_id = auth.uid() and month = (public.contest_current_month() - interval '1 month')::date
  )
  select public.contest_current_month(),
         (select id from cur), (select song_id from cur),
         (select coalesce(sum(d.amount_usd), 0) from public.donations d join cur on d.contest_entry_id = cur.id where d.status = 'verified'),
         (select coalesce(sum(d.amount_usd), 0) from public.donations d join cur on d.contest_entry_id = cur.id where d.status = 'pending'),
         (select count(*)::int from public.donations d join cur on d.contest_entry_id = cur.id where d.status = 'verified'),
         (select song_id from prev), (select tier from prev), (select final_total_usd from prev)
  where auth.uid() is not null;
$$;
revoke execute on function public.my_contest_status() from public, anon;
grant execute on function public.my_contest_status() to authenticated;

-- ---------- 5. Bonis nan liv kont lan + Boost "contest" ----------
alter table public.ledger_groups drop constraint if exists ledger_groups_kind_check;
alter table public.ledger_groups add constraint ledger_groups_kind_check
  check (kind in ('opening_balance', 'tip', 'gift', 'sale', 'stream_earning',
                  'pool_adjustment', 'withdrawal_hold', 'withdrawal_release',
                  'payout', 'collaborator_payout', 'adjustment', 'contest_bonus'));

alter table public.boost_purchases drop constraint if exists boost_purchases_source_check;
alter table public.boost_purchases add constraint boost_purchases_source_check
  check (source in ('paid', 'pro_free', 'contest'));
alter table public.boost_purchases drop constraint if exists boost_purchases_amount_check;
alter table public.boost_purchases add constraint boost_purchases_amount_check
  check (amount >= 0 and (amount > 0 or source in ('pro_free', 'contest')));

-- ---------- 6. Fèmen mwa yo (otomatik) ----------
-- Fèmen tout mwa ki fini yo: kou pa gen don konkou "pending" ankò, oswa 7 jou apre fen mwa a.
-- Li ka kouri plizyè fwa san danje (yon antre fèmen yon sèl fwa; liv kont lan gen kle inik).
create or replace function public.contest_finalize_due()
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  m       record;
  e       record;
  v_count integer := 0;
  v_total numeric;
  v_n     integer;
  v_tier  smallint;
  v_bonus bigint;
  v_days  integer;
  v_until timestamptz;
  v_month_end timestamptz;
begin
  for m in
    select distinct month from public.artist_contest_entries
    where finalized_at is null and month < public.contest_current_month()
    order by month
  loop
    v_month_end := ((m.month + interval '1 month')::timestamp) at time zone 'America/Port-au-Prince';
    if now() < v_month_end + interval '7 days'
       and exists (select 1 from public.donations d join public.artist_contest_entries x on x.id = d.contest_entry_id
                   where x.month = m.month and d.status = 'pending') then
      continue;  -- admin poko fin valide don dènye jou yo
    end if;

    for e in
      select * from public.artist_contest_entries where month = m.month and finalized_at is null for update
    loop
      select coalesce(sum(amount_usd), 0), count(*)::int into v_total, v_n
      from public.donations where contest_entry_id = e.id and status = 'verified';
      v_tier := case when v_total >= 100 then 2 when v_total >= 50 then 1 else 0 end;
      v_bonus := null;
      v_until := null;

      -- $100+: UpMizik remèt 5 % (85 % → 90 %) sou tout lajan konkou mwa a
      if v_tier = 2 then
        v_bonus := round(v_total * 0.05 * 1000000)::bigint;
        perform public.post_ledger_group(
          'contest_bonus:' || e.id, 'contest_bonus', now(), 'artist_contest_entry', e.id,
          jsonb_build_array(
            jsonb_build_object('account', 'artist', 'artist_id', e.artist_id, 'amount_micro', v_bonus, 'song_id', e.song_id),
            jsonb_build_object('account', 'platform_receipts', 'amount_micro', -v_bonus)
          ),
          jsonb_build_object('month', e.month, 'total_usd', v_total, 'rate', '90/10')
        );
      end if;

      -- $50+: Boost sou chante konkou a (2 oswa 7 jou), si chante a toujou la
      if v_tier >= 1 then
        v_days := case when v_tier = 2 then 7 else 2 end;
        perform set_config('upmizik.boost_admin', '1', true);
        update public.songs
        set is_boosted = true, boost_type = 'mizik', boost_days = v_days,
            boost_expires_at = greatest(coalesce(boost_expires_at, now()), now()) + make_interval(days => v_days)
        where id = e.song_id and archived_at is null
        returning boost_expires_at into v_until;
        perform set_config('upmizik.boost_admin', '', true);
        if v_until is not null then
          insert into public.boost_purchases (artist_id, boost_type, target_id, plan_id, amount, duration_days, method,
                                              proof_path, status, starts_at, expires_at, source, reviewed_at)
          values (e.artist_id, 'mizik', e.song_id, null, 0, v_days, null, null, 'active', now(), v_until, 'contest', now());
        end if;
      end if;

      update public.artist_contest_entries
      set finalized_at = now(), final_total_usd = v_total, final_donations = v_n, tier = v_tier,
          bonus_micro = v_bonus, boost_until = v_until
      where id = e.id;

      perform public.notify(e.artist_id, 'account', 'Rezilta Artist Contest',
        case v_tier
          when 2 then 'Bravo! Ou ranmase $' || to_char(v_total, 'FM999999990.00') || '. Ou jwenn 90 % sou tout lajan konkou a (bonis la nan balans ou) ak 7 jou Boost.'
          when 1 then 'Bravo! Ou ranmase $' || to_char(v_total, 'FM999999990.00') || '. Ou jwenn 2 jou Boost sou chante konkou a.'
          else 'Artist Contest la fini. Ou ranmase $' || to_char(v_total, 'FM999999990.00') || '. Antre ankò mwa sa a ak yon lòt chante!'
        end,
        '/dashboard#konkou');
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.contest_finalize_due() from public, anon, authenticated;

-- Admin ka fòse l kouri (pa egzanp pou tès)
create or replace function public.admin_contest_finalize_due()
returns integer
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin sèlman';
  end if;
  return public.contest_finalize_due();
end;
$$;
revoke execute on function public.admin_contest_finalize_due() from public, anon;
grant execute on function public.admin_contest_finalize_due() to authenticated;

-- Chak èdtan (minit 20), si pg_cron aktive
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('upmizik-contest-close', '20 * * * *', 'select public.contest_finalize_due()');
  end if;
end;
$$;
