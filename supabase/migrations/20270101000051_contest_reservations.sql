-- =====================================================================
-- ARTIST CONTEST: REZÈVE PLAS (pre-kòmand) + RAPÈL
--  * Sou paj konkou a, moun ki konekte ka klike yon bouton:
--      - Atis apwouve: chwazi yon chante davans. Jou konkou a lanse (minwi lè Ayiti),
--        chante a antre otomatikman, ak menm règ yo ak contest_join.
--      - Lòt moun (koutè, atis poko valide): yon rapèl sèlman.
--  * Notifikasyon: 24 è anvan, epi nan moman konkou a lanse.
--  * Kantite rezèvasyon yo piblik (paj la montre l depi gen 10 atis).
--  * Rezèvasyon an toujou pou PWOCHEN konkou a: premye mwa a si konkou a poko kòmanse,
--    sinon mwa pwochen an.
-- =====================================================================

-- ---------- 1. Tablo ----------
create table if not exists public.contest_reservations (
  id           uuid primary key default gen_random_uuid(),
  month        date not null check (extract(day from month) = 1),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  song_id      uuid references public.songs (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  reminded_at  timestamptz,          -- rapèl 24 è a voye
  launched_at  timestamptz,          -- notifikasyon lansman an voye
  result       text check (result in ('entered', 'reminded', 'failed')),
  entry_id     uuid references public.artist_contest_entries (id) on delete set null,
  fail_reason  text,
  unique (month, user_id)
);
create index if not exists contest_reservations_month_idx on public.contest_reservations (month) where launched_at is null;

alter table public.contest_reservations enable row level security;
-- Chak moun wè pwòp rezèvasyon pa l sèlman. Pa gen ekriti dirèk: se fonksyon yo sèlman.
drop policy if exists "Moun nan wè rezèvasyon pa l" on public.contest_reservations;
create policy "Moun nan wè rezèvasyon pa l" on public.contest_reservations
  for select to authenticated using (user_id = auth.uid());
revoke insert, update, delete on public.contest_reservations from anon, authenticated;

-- ---------- 2. Ki mwa rezèvasyon an ye ----------
create or replace function public.contest_reserve_month()
returns date
language sql
stable
security definer set search_path = ''
as $$
  select case
    when public.contest_current_month() < public.contest_start_month() then public.contest_start_month()
    else (public.contest_current_month() + interval '1 month')::date
  end;
$$;
grant execute on function public.contest_reserve_month() to anon, authenticated;

-- Minwi lè Ayiti pou premye jou yon mwa
create or replace function public.contest_month_start_at(p_month date)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (p_month::timestamp) at time zone 'America/Port-au-Prince';
$$;

-- ---------- 3. Rezève / anile ----------
create or replace function public.contest_reserve(p_song uuid default null)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_month  date := public.contest_reserve_month();
  v_artist boolean;
begin
  if v_uid is null then
    raise exception 'Ou dwe konekte';
  end if;
  v_artist := exists (select 1 from public.profiles where id = v_uid and role = 'artist' and status = 'approved');

  if p_song is not null then
    if not v_artist then
      raise exception 'Se atis ki gen kont apwouve sèlman ki ka rezève yon plas ak yon chante';
    end if;
    if not exists (select 1 from public.songs where id = p_song and artist_id = v_uid and archived_at is null) then
      raise exception 'Chante sa a pa egziste oswa se pa pa w';
    end if;
    -- Menm règ ak contest_join: pa menm chante a 2 mwa youn dèyè lòt
    if exists (select 1 from public.artist_contest_entries
               where artist_id = v_uid and song_id = p_song and month = (v_month - interval '1 month')::date) then
      raise exception 'Chante sa a deja nan konkou mwa anvan an. Chwazi yon lòt chante.';
    end if;
  end if;

  insert into public.contest_reservations as r (month, user_id, song_id)
  values (v_month, v_uid, p_song)
  on conflict (month, user_id) do update
    set song_id = excluded.song_id, updated_at = now()
    where r.launched_at is null;

  return jsonb_build_object('month', v_month, 'song_id', p_song);
end;
$$;
revoke execute on function public.contest_reserve(uuid) from public, anon;
grant execute on function public.contest_reserve(uuid) to authenticated;

create or replace function public.contest_unreserve()
returns void
language sql
security definer set search_path = ''
as $$
  delete from public.contest_reservations
  where user_id = auth.uid() and month = public.contest_reserve_month() and launched_at is null;
$$;
revoke execute on function public.contest_unreserve() from public, anon;
grant execute on function public.contest_unreserve() to authenticated;

-- Rezèvasyon moun ki konekte a pou pwochen konkou a
create or replace function public.my_contest_reservation()
returns table (month date, song_id uuid, song_title text, created_at timestamptz)
language sql
stable
security definer set search_path = ''
as $$
  select r.month, r.song_id, s.title, r.created_at
  from public.contest_reservations r
  left join public.songs s on s.id = r.song_id and s.archived_at is null
  where r.user_id = auth.uid() and r.month = public.contest_reserve_month();
$$;
revoke execute on function public.my_contest_reservation() from public, anon;
grant execute on function public.my_contest_reservation() to authenticated;

-- Kantite (piblik): atis (kont atis) ak lòt moun
create or replace function public.contest_reservation_counts()
returns table (month date, artists integer, others integer)
language sql
stable
security definer set search_path = ''
as $$
  select public.contest_reserve_month(),
         count(*) filter (where p.role = 'artist')::int,
         count(*) filter (where p.role is distinct from 'artist')::int
  from public.contest_reservations r
  join public.profiles p on p.id = r.user_id
  where r.month = public.contest_reserve_month() and p.archived_at is null;
$$;
grant execute on function public.contest_reservation_counts() to anon, authenticated;

-- Lis pou admin nan
create or replace function public.admin_contest_reservations()
returns table (month date, user_id uuid, display_name text, role text, status text,
               song_id uuid, song_title text, created_at timestamptz, result text, fail_reason text)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admin sèlman';
  end if;
  return query
  select r.month, r.user_id, p.display_name, p.role::text, p.status::text,
         r.song_id, s.title, r.created_at, r.result, r.fail_reason
  from public.contest_reservations r
  join public.profiles p on p.id = r.user_id
  left join public.songs s on s.id = r.song_id
  where r.month >= public.contest_current_month() and p.archived_at is null
  order by r.month, (p.role = 'artist') desc, r.created_at;
end;
$$;
revoke execute on function public.admin_contest_reservations() from public, anon;
grant execute on function public.admin_contest_reservations() to authenticated;

-- ---------- 4. Antre otomatik (menm règ ak contest_join) ----------
create or replace function public.contest_enter_for(p_uid uuid, p_song uuid, p_month date)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.profiles where id = p_uid and role = 'artist' and status = 'approved') then
    raise exception 'Kont atis ou pa apwouve';
  end if;
  if p_month < public.contest_start_month() then
    raise exception 'Konkou a poko kòmanse';
  end if;
  -- Atis la te deja antre poukont li: nou kenbe antre pa l la
  select id into v_id from public.artist_contest_entries where month = p_month and artist_id = p_uid;
  if v_id is not null then
    return v_id;
  end if;
  if p_song is null or not exists (select 1 from public.songs where id = p_song and artist_id = p_uid and archived_at is null) then
    raise exception 'Chante ou te chwazi a pa disponib ankò';
  end if;
  if exists (select 1 from public.artist_contest_entries
             where artist_id = p_uid and song_id = p_song and month = (p_month - interval '1 month')::date) then
    raise exception 'Chante a te deja nan konkou mwa anvan an';
  end if;
  insert into public.artist_contest_entries (month, artist_id, song_id)
  values (p_month, p_uid, p_song)
  on conflict (month, artist_id) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.artist_contest_entries where month = p_month and artist_id = p_uid;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.contest_enter_for(uuid, uuid, date) from public, anon, authenticated;

-- ---------- 5. Travay otomatik: rapèl 24 è + lansman ----------
-- p_now: pou tès yo sèlman (pa default = kounye a). Li ka kouri plizyè fwa san danje.
create or replace function public.contest_reservations_run(p_now timestamptz default now())
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  v_cur   date := (date_trunc('month', p_now at time zone 'America/Port-au-Prince'))::date;
  v_count integer := 0;
  r       record;
  v_entry uuid;
  v_title text;
begin
  -- a) Rapèl 24 è anvan
  for r in
    select x.id, x.user_id, x.song_id, x.month, (p.role = 'artist' and p.status = 'approved') as artist, (p.role = 'artist') as artist_role, s.title
    from public.contest_reservations x
    join public.profiles p on p.id = x.user_id
    left join public.songs s on s.id = x.song_id and s.archived_at is null
    where x.reminded_at is null and x.launched_at is null and p.archived_at is null
      and p_now >= public.contest_month_start_at(x.month) - interval '24 hours'
      and p_now <  public.contest_month_start_at(x.month)
    for update of x skip locked
  loop
    if r.artist and r.title is not null then
      perform public.notify(r.user_id, 'account', 'Artist Contest la kòmanse demen',
        'Plas ou rezève ak « ' || r.title || ' ». N ap antre l pou ou otomatikman a minwi (lè Ayiti).',
        '/artist-contest');
    elsif r.artist then
      perform public.notify(r.user_id, 'account', 'Artist Contest la kòmanse demen',
        'Konkou a lanse a minwi (lè Ayiti). Chwazi chante w pou w pare.',
        '/artist-contest');
    elsif r.artist_role then
      perform public.notify(r.user_id, 'account', 'Artist Contest la kòmanse demen',
        'Konkou a lanse a minwi (lè Ayiti). Kont atis ou poko valide: lè ekip la valide l, w ap ka antre.',
        '/artist-contest');
    else
      perform public.notify(r.user_id, 'account', 'Artist Contest la kòmanse demen',
        'Konkou a lanse a minwi (lè Ayiti). Vin sipòte atis ou renmen yo.',
        '/artist-contest');
    end if;
    update public.contest_reservations set reminded_at = p_now where id = r.id;
    v_count := v_count + 1;
  end loop;

  -- b) Lansman: mwa a kòmanse
  for r in
    select x.id, x.user_id, x.song_id, x.month, (p.role = 'artist' and p.status = 'approved') as artist, (p.role = 'artist') as artist_role
    from public.contest_reservations x
    join public.profiles p on p.id = x.user_id
    where x.launched_at is null and x.month <= v_cur and x.month >= public.contest_start_month()
      and p.archived_at is null
    for update of x skip locked
  loop
    if r.artist and (r.song_id is not null
                     or exists (select 1 from public.artist_contest_entries e where e.month = r.month and e.artist_id = r.user_id)) then
      begin
        v_entry := public.contest_enter_for(r.user_id, r.song_id, r.month);
        select s.title into v_title
        from public.artist_contest_entries e join public.songs s on s.id = e.song_id
        where e.id = v_entry;
        update public.contest_reservations
        set launched_at = p_now, result = 'entered', entry_id = v_entry
        where id = r.id;
        perform public.notify(r.user_id, 'account', 'Artist Contest la lanse!',
          '« ' || coalesce(v_title, '') || ' » antre nan konkou a. Pataje lyen ou pou fanatik ou yo ka sipòte w.',
          '/artist-contest?atis=' || r.user_id);
      exception when others then
        update public.contest_reservations
        set launched_at = p_now, result = 'failed', fail_reason = left(sqlerrm, 300)
        where id = r.id;
        perform public.notify(r.user_id, 'account', 'Artist Contest la lanse!',
          'Nou pa t ka antre chante ou te rezève a: ' || left(sqlerrm, 200) || '. Chwazi yon chante nan dashboard ou.',
          '/dashboard#konkou');
      end;
    elsif r.artist then
      update public.contest_reservations set launched_at = p_now, result = 'reminded' where id = r.id;
      perform public.notify(r.user_id, 'account', 'Artist Contest la lanse!',
        'Antre ak yon chante depi nan dashboard ou.',
        '/dashboard#konkou');
    elsif r.artist_role then
      update public.contest_reservations set launched_at = p_now, result = 'reminded' where id = r.id;
      perform public.notify(r.user_id, 'account', 'Artist Contest la lanse!',
        'Kont atis ou poko valide. Lè ekip la valide l, w ap ka antre depi nan dashboard ou.',
        '/dashboard#konkou');
    else
      update public.contest_reservations set launched_at = p_now, result = 'reminded' where id = r.id;
      perform public.notify(r.user_id, 'account', 'Artist Contest la lanse!',
        'Vin sipòte atis ou renmen yo. Ou se atis? Vin atis sou UpMizik pou w antre nan pwochen konkou a.',
        '/artist-contest');
    end if;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;
revoke execute on function public.contest_reservations_run(timestamptz) from public, anon, authenticated;

-- Chak 10 minit, si pg_cron aktive
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('upmizik-contest-reservations', '*/10 * * * *', 'select public.contest_reservations_run()');
  end if;
end;
$$;
