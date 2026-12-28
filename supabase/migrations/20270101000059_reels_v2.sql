-- =====================================================================
-- REELS, pati 3:
--  1. Koupe videyo a: atis la chwazi yon moso 60 s maks (trim_start/trim_end), menm jan ak estati yo.
--     Videyo orijinal la ka dire jiska 3 minit; fanatik yo wè moso a sèlman.
--  2. Imaj aperçu atis la chwazi (cover_path, nan bucket "covers": <atis>/reels/...).
--  3. Atis la dwe konfime li gen dwa sou videyo a ak mizik li (rights_confirmed_at).
--  4. Kontè vi ki pa ka twonpe (menm modèl ak ekout yo): yon vi konte apre 3 s,
--     1 fwa pa moun (oswa aparèy) pa reel pa 24 è, maks 25 pa rezo pa reel chak èdtan.
--  5. Lis videyo pou efase sou Bunny: yon videyo kite lis la sèlman APRE Bunny konfime l efase l.
-- =====================================================================

alter table public.reels
  add column cover_path          text check (cover_path is null or char_length(cover_path) <= 300),
  add column trim_start          numeric(6,1) check (trim_start is null or trim_start >= 0),
  add column trim_end            numeric(6,1),
  add column view_count          integer not null default 0 check (view_count >= 0),
  add column rights_confirmed_at timestamptz;

alter table public.reels drop constraint if exists reels_duration_seconds_check;
alter table public.reels add constraint reels_duration_seconds_check check (duration_seconds between 0 and 180);

-- ---------- Kreye (nouvo paramèt: dwa, aperçu, moso) ----------
drop function public.reel_create(text, text, text, text[]);
create function public.reel_create(
  p_secret text, p_video_id text, p_title text, p_hashtags text[],
  p_rights boolean, p_cover_path text default null,
  p_trim_start numeric default null, p_trim_end numeric default null
)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_tags text[];
  v_id   uuid;
begin
  if not public.reels_secret_ok(p_secret) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if v_uid is null then
    raise exception 'Konekte pou w mete yon reel';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid and role = 'artist' and status = 'approved' and archived_at is null) then
    raise exception 'Se atis apwouve sèlman ki ka mete reels';
  end if;
  if not public.is_pro(v_uid) then
    raise exception 'Reels yo se pou atis Pro yo';
  end if;
  if p_rights is not true then
    raise exception 'Konfime ou gen dwa sou videyo a ak mizik li';
  end if;
  if p_cover_path is not null and p_cover_path not like v_uid::text || '/reels/%' then
    raise exception 'Imaj aperçu a pa valid';
  end if;
  if (p_trim_start is null) <> (p_trim_end is null)
     or (p_trim_end is not null and (p_trim_start < 0 or p_trim_end <= p_trim_start or p_trim_end - p_trim_start > 60.1)) then
    raise exception 'Moso videyo a dwe dire 60 segonn oswa mwens';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('reel-create:' || v_uid::text, 0));
  if (select count(*) from public.reel_uploads_log where artist_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'Ou rive nan limit 5 reels pa jou a';
  end if;

  select coalesce(array_agg(distinct t), '{}') into v_tags
  from (
    select lower(regexp_replace(trim(x), '^#+', '')) as t
    from unnest(coalesce(p_hashtags, '{}')) x
  ) s
  where t ~ '^[[:alnum:]_]{1,40}$';
  v_tags := v_tags[1:10];

  insert into public.reels (artist_id, bunny_video_id, title, hashtags, cover_path, trim_start, trim_end, rights_confirmed_at)
  values (v_uid, lower(p_video_id), trim(p_title), v_tags, p_cover_path, p_trim_start, p_trim_end, now())
  returning id into v_id;
  insert into public.reel_uploads_log (artist_id) values (v_uid);
  return v_id;
end;
$$;
revoke execute on function public.reel_create(text, text, text, text[], boolean, text, numeric, numeric) from public, anon;
grant execute on function public.reel_create(text, text, text, text[], boolean, text, numeric, numeric) to authenticated;

-- ---------- Pare: videyo orijinal ≤ 3 min, moso fanatik yo wè ≤ 60 s ----------
create or replace function public.reel_set_status(p_secret text, p_reel uuid, p_status text, p_duration integer default null, p_width integer default null, p_height integer default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  v_reel public.reels;
begin
  if not public.reels_secret_ok(p_secret) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_status not in ('processing', 'ready', 'failed') then
    raise exception 'Eta sa a pa valid';
  end if;
  select * into v_reel from public.reels where id = p_reel and artist_id = auth.uid() and status <> 'ready';
  if not found then
    return;
  end if;
  if p_status = 'ready' then
    if p_duration is null or p_duration not between 1 and 180 then
      raise exception 'Videyo a dwe dire 3 minit oswa mwens';
    end if;
    if (v_reel.trim_end is null and p_duration > 60) or (v_reel.trim_end is not null and v_reel.trim_start >= p_duration) then
      raise exception 'Moso videyo a dwe dire 60 segonn oswa mwens';
    end if;
  end if;
  update public.reels
  set status = p_status,
      duration_seconds = coalesce(p_duration, duration_seconds),
      width = coalesce(p_width, width),
      height = coalesce(p_height, height)
  where id = p_reel;
end;
$$;

-- ---------- Vi yo ----------
create table public.reel_views (
  id          uuid primary key default gen_random_uuid(),
  reel_id     uuid not null references public.reels (id) on delete cascade,
  user_id     uuid references public.profiles (id) on delete set null,
  visitor_id  uuid,
  ip_hash     text,
  started_at  timestamptz not null default now(),
  counted     boolean not null default false
);
create index reel_views_reel_idx on public.reel_views (reel_id, started_at desc);
create index reel_views_ip_idx on public.reel_views (ip_hash, reel_id, started_at) where ip_hash is not null;
alter table public.reel_views enable row level security; -- pa gen règ: fonksyon yo sèlman

-- Lè videyo a kòmanse jwe
create function public.reel_view_start(p_reel uuid, p_visitor uuid default null)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.reels where id = p_reel and status = 'ready' and hidden_at is null) then
    return null;
  end if;
  insert into public.reel_views (reel_id, user_id, visitor_id, ip_hash)
  values (p_reel, auth.uid(), case when auth.uid() is null then p_visitor end, public.request_ip_hash())
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.reel_view_start(uuid, uuid) from public;
grant execute on function public.reel_view_start(uuid, uuid) to anon, authenticated;

-- Apre 3 s: vi a konte si règ yo respekte. Retounen nouvo kantite vi yo (oswa null).
create function public.reel_view_confirm(p_view uuid)
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  v      public.reel_views;
  v_key  text;
  v_n    integer;
  v_cnt  integer;
begin
  select * into v from public.reel_views where id = p_view and not counted;
  if not found or now() - v.started_at < interval '3 seconds' or now() - v.started_at > interval '2 hours' then
    return null;
  end if;
  -- Atis la pa konte pwòp vi li
  if v.user_id is not null and exists (select 1 from public.reels r where r.id = v.reel_id and r.artist_id = v.user_id) then
    return null;
  end if;
  v_key := coalesce(v.user_id::text, 'v:' || v.visitor_id::text, 'ip:' || v.ip_hash);
  if v_key is null then
    return null;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('reel-view:' || v.reel_id::text || ':' || coalesce(v.ip_hash, v_key), 0));

  -- 1 vi pa moun (oswa aparèy) pa reel pa 24 è
  if exists (
    select 1 from public.reel_views p
    where p.reel_id = v.reel_id and p.counted and p.started_at > now() - interval '24 hours'
      and coalesce(p.user_id::text, 'v:' || p.visitor_id::text, 'ip:' || p.ip_hash) = v_key
  ) then
    return null;
  end if;

  -- Vizitè: maks 25 vi pa rezo pa reel chak èdtan
  if v.user_id is null and v.ip_hash is not null then
    select count(*) into v_n from public.reel_views p
    where p.ip_hash = v.ip_hash and p.reel_id = v.reel_id and p.user_id is null and p.counted
      and p.started_at > now() - interval '1 hour';
    if v_n >= 25 then
      return null;
    end if;
  end if;

  update public.reel_views set counted = true where id = v.id;
  update public.reels set view_count = view_count + 1 where id = v.reel_id returning view_count into v_cnt;
  return v_cnt;
end;
$$;
revoke execute on function public.reel_view_confirm(uuid) from public;
grant execute on function public.reel_view_confirm(uuid) to anon, authenticated;

-- ---------- Lis efasaj Bunny: konfime apre siksè ----------
alter table public.reel_video_cleanup add column claimed_at timestamptz;

create or replace function public.reel_cleanup_take(p_secret text)
returns setof text
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.reels_secret_ok(p_secret) then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  insert into public.reel_video_cleanup (video_id)
  select bunny_video_id from public.reels
  where status <> 'ready' and created_at < now() - interval '24 hours'
  on conflict do nothing;
  delete from public.reels where status <> 'ready' and created_at < now() - interval '24 hours';

  -- Prete yo pou 15 minit: si sèvè a pa konfime, yo tounen nan lis la
  return query
    update public.reel_video_cleanup set claimed_at = now()
    where video_id in (
      select video_id from public.reel_video_cleanup
      where claimed_at is null or claimed_at < now() - interval '15 minutes'
      order by queued_at
      limit 50
      for update skip locked
    )
    returning video_id;
end;
$$;

create function public.reel_cleanup_done(p_secret text, p_ids text[])
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.reels_secret_ok(p_secret) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  delete from public.reel_video_cleanup where video_id = any (coalesce(p_ids, '{}'));
end;
$$;
revoke execute on function public.reel_cleanup_done(text, text[]) from public, anon;
grant execute on function public.reel_cleanup_done(text, text[]) to anon, authenticated;

-- Efase yon reel: videyo a ale nan lis la tou (sèvè a efase l epi konfime)
create or replace function public.reel_delete(p_secret text, p_reel uuid)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  v_video text;
begin
  if not public.reels_secret_ok(p_secret) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  delete from public.reels
  where id = p_reel and (artist_id = auth.uid() or public.is_admin())
  returning bunny_video_id into v_video;
  if v_video is not null then
    insert into public.reel_video_cleanup (video_id) values (v_video) on conflict do nothing;
  end if;
  return v_video;
end;
$$;
