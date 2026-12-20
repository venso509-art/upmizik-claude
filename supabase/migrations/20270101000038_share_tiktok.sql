-- =====================================================================
-- PATAJ VIDEYO (TikTok, Instagram, WhatsApp...): faz 1, baz done a
--
-- 1. Chante yo jwenn: yon lyen kout (share_slug), moman videyo a kòmanse
--    (highlight_start_seconds), ak yon switch pou atis la bloke pataj videyo (share_enabled).
-- 2. share_assets: lis videyo (15 s / 30 s) pou "worker" a fè ak ffmpeg, ak kach yo.
-- 3. share_workers: kont Supabase espesyal worker a (pa gen kle service_role).
-- 4. Bucket "share": videyo yo (tout moun ka li, se worker a sèlman ki ka ekri).
-- 5. share_visits: konbyen moun klike sou lyen kout la, pa jou ak pa sous
--    (pa gen IP, pa gen ID moun, pa gen navigatè).
-- 6. song_plays.source + start_play(p_source): ki sous yon ekout soti.
-- 7. artist_share_sources(): "Kote moun k ap koute w yo soti" pou dashboard atis la.
-- =====================================================================

-- ---------- 0. Sous yo (lis fèmen) ----------
create or replace function public.normalize_share_source(p_source text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_source is null or btrim(p_source) = '' then null
    when lower(btrim(p_source)) in ('tiktok', 'instagram', 'whatsapp', 'facebook', 'other') then lower(btrim(p_source))
    else 'other'
  end;
$$;

-- ---------- 1. Kolòn nouvo sou chante yo ----------
alter table public.songs
  add column if not exists share_slug              text,
  add column if not exists highlight_start_seconds integer check (highlight_start_seconds between 0 and 7200),
  add column if not exists share_enabled           boolean not null default true;

-- 7 karaktè base62 (a-z A-Z 0-9). Se pa yon sekrè: se jis yon lyen kout.
create or replace function public.new_share_slug()
returns text
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  v_chars constant text := 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- san 0/O, 1/l/I
  v_slug  text;
begin
  loop
    v_slug := '';
    for i in 1..7 loop
      v_slug := v_slug || substr(v_chars, 1 + floor(random() * length(v_chars))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.songs where share_slug = v_slug);
  end loop;
  return v_slug;
end;
$$;
revoke execute on function public.new_share_slug() from public, anon, authenticated;

-- Ranpli lyen kout chante ki la deja
do $$
declare r record;
begin
  for r in select id from public.songs where share_slug is null loop
    update public.songs set share_slug = public.new_share_slug() where id = r.id;
  end loop;
end $$;

alter table public.songs alter column share_slug set not null;
create unique index if not exists songs_share_slug_key on public.songs (share_slug);

-- Atis la pa ka chwazi ni chanje lyen kout la (se baz done a ki ba l)
create or replace function public.songs_share_slug_guard()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.share_slug := public.new_share_slug();
  elsif new.share_slug is distinct from old.share_slug then
    new.share_slug := old.share_slug;
  end if;
  return new;
end;
$$;
revoke execute on function public.songs_share_slug_guard() from public, anon, authenticated;

drop trigger if exists songs_share_slug on public.songs;
create trigger songs_share_slug before insert or update on public.songs
  for each row execute function public.songs_share_slug_guard();

-- Kote videyo a kòmanse (an segonn). Menm règ la ekri an TypeScript tou (src/lib/shareCard).
--   - Atis la chwazi yon moman: nou pran l, men n pa depase fen chante a.
--   - Sinon: 0:30 si chante a ase long pou tout videyo a, sinon 0:00.
create or replace function public.share_clip_start(p_duration integer, p_highlight integer, p_length integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_highlight is not null then
      case when p_duration is null then p_highlight
           else greatest(0, least(p_highlight, p_duration - p_length)) end
    when p_duration is not null and p_duration >= 30 + p_length then 30
    else 0
  end;
$$;

-- Yon chante piblik (pa achive, atis la pa achive) ki gen pataj videyo limen
create or replace function public.song_is_shareable(p_song_id uuid)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.songs s
    join public.profiles a on a.id = s.artist_id
    where s.id = p_song_id
      and s.archived_at is null
      and a.archived_at is null
      and s.share_enabled
  );
$$;
grant execute on function public.song_is_shareable(uuid) to anon, authenticated;

-- ---------- 2. Kont worker a ----------
create table if not exists public.share_workers (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.share_workers enable row level security;   -- pa gen policy: pèsonn pa li l dirèkteman

create or replace function public.is_share_worker()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.share_workers where user_id = (select auth.uid()));
$$;
grant execute on function public.is_share_worker() to authenticated;

-- ---------- 3. Videyo yo (lis travay + kach) ----------
create table if not exists public.share_assets (
  id             uuid primary key default gen_random_uuid(),
  song_id        uuid references public.songs (id) on delete set null,   -- null = chante a efase: worker a efase fichye a
  kind           text not null check (kind in ('clip15', 'clip30')),
  cache_key      text not null unique,
  start_seconds  integer not null check (start_seconds >= 0),
  length_seconds integer not null check (length_seconds in (15, 30)),
  status         text not null default 'queued' check (status in ('queued', 'rendering', 'ready', 'failed', 'stale')),
  path           text,
  bytes          bigint,
  error          text,
  attempts       integer not null default 0,
  requested_by   uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  claimed_at     timestamptz,
  finished_at    timestamptz
);
create index if not exists share_assets_queue_idx on public.share_assets (created_at) where status in ('queued', 'rendering');
create index if not exists share_assets_song_idx  on public.share_assets (song_id, kind);
alter table public.share_assets enable row level security;   -- pa gen policy: tout bagay pase nan fonksyon yo

-- Kle kach la: chanje tit, kouvèti, non atis, moman kòmansman oswa desen = nouvo videyo.
-- Monte v_design lè desen videyo a chanje (yon lòt migration).
create or replace function public.share_cache_key(p_song_id uuid, p_kind text)
returns text
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_design constant integer := 1;
  v_len    integer := case p_kind when 'clip15' then 15 when 'clip30' then 30 end;
  s        record;
begin
  select so.title, so.cover_path, so.audio_path, so.duration_seconds, so.highlight_start_seconds, so.share_slug,
         a.display_name
    into s
  from public.songs so join public.profiles a on a.id = so.artist_id
  where so.id = p_song_id;
  if not found or v_len is null then
    return null;
  end if;
  return md5(concat_ws('|', p_song_id::text, p_kind,
                       public.share_clip_start(s.duration_seconds, s.highlight_start_seconds, v_len)::text,
                       coalesce(s.cover_path, '-'), s.audio_path, s.title, s.display_name, s.share_slug,
                       v_design::text));
end;
$$;
revoke execute on function public.share_cache_key(uuid, text) from public, anon, authenticated;

-- Yon moun mande yon videyo. Retounen jsonb: { status, id, path }.
-- status: ready | queued | rendering | failed | disabled | rate_limited | busy | not_found
create or replace function public.request_share_asset(p_song_id uuid, p_kind text)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_ip   text := public.request_ip_hash();
  v_len  integer := case p_kind when 'clip15' then 15 when 'clip30' then 30 end;
  v_key  text;
  v_dur  integer;
  v_hl   integer;
  v_found boolean;
  v_id   uuid;
  a      record;
begin
  if v_len is null then
    return jsonb_build_object('status', 'not_found');
  end if;
  if not exists (select 1 from public.songs where id = p_song_id) then
    return jsonb_build_object('status', 'not_found');
  end if;
  if not public.song_is_shareable(p_song_id) then
    return jsonb_build_object('status', 'disabled');
  end if;

  v_key := public.share_cache_key(p_song_id, p_kind);

  -- Deja nan kach (oswa deja nan liy): gratis
  select * into a from public.share_assets where cache_key = v_key;
  v_found := found;
  if v_found and (a.status in ('ready', 'queued', 'rendering')
                or (a.status = 'failed' and a.finished_at > now() - interval '1 hour')) then
    return jsonb_build_object('status', a.status, 'id', a.id, 'path', a.path);
  end if;

  -- Yon ansyen videyo ki koresponn ankò (egz. atis la remete ansyen tit la) e fichye a la toujou: reutilize l
  if v_found and a.status = 'stale' and a.path is not null and a.song_id is not null then
    update public.share_assets set status = 'stale', finished_at = coalesce(finished_at, now())
    where song_id = p_song_id and kind = p_kind and cache_key <> v_key and status <> 'stale';
    update public.share_assets set status = 'ready', finished_at = now() where id = a.id;
    return jsonb_build_object('status', 'ready', 'id', a.id, 'path', a.path);
  end if;

  -- Nouvo videyo: limit pa moun (10/èdtan pou kont, 3/èdtan pou vizitè pa IP)
  if v_uid is not null then
    if not public.tracking_allowed('share-render:' || v_uid::text, 10, 3600) then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  elsif not public.tracking_allowed('share-render-ip:' || coalesce(v_ip, 'unknown'), 3, 3600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  -- Pa plis pase 30 videyo nan liy an menm tan
  if (select count(*) from public.share_assets where status in ('queued', 'rendering')) >= 30 then
    return jsonb_build_object('status', 'busy');
  end if;

  select duration_seconds, highlight_start_seconds into v_dur, v_hl
  from public.songs where id = p_song_id;

  -- Ansyen videyo menm chante a (tit/kouvèti/moman chanje): worker a ap efase yo apre 7 jou
  update public.share_assets set status = 'stale', finished_at = coalesce(finished_at, now())
  where song_id = p_song_id and kind = p_kind and cache_key <> v_key and status <> 'stale';

  if v_found then
    -- Re-eseye yon videyo ki te echwe sa gen plis pase 1 èdtan (oswa yon ansyen san fichye)
    update public.share_assets
    set status = 'queued', attempts = 0, error = null, path = null, bytes = null,
        claimed_at = null, finished_at = null, requested_by = v_uid,
        song_id = p_song_id, start_seconds = public.share_clip_start(v_dur, v_hl, v_len)
    where id = a.id;
    return jsonb_build_object('status', 'queued', 'id', a.id, 'path', null);
  end if;

  insert into public.share_assets (song_id, kind, cache_key, start_seconds, length_seconds, requested_by)
  values (p_song_id, p_kind, v_key, public.share_clip_start(v_dur, v_hl, v_len), v_len, v_uid)
  on conflict (cache_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.share_assets where cache_key = v_key;
  end if;
  return jsonb_build_object('status', 'queued', 'id', v_id, 'path', null);
end;
$$;
revoke execute on function public.request_share_asset(uuid, text) from public;
grant execute on function public.request_share_asset(uuid, text) to anon, authenticated;

-- Navigatè a tcheke si videyo a pare (san l pa wè ki moun ki te mande l)
create or replace function public.share_asset_status(p_id uuid)
returns jsonb
language sql
stable
security definer set search_path = ''
as $$
  select jsonb_build_object('status', a.status, 'id', a.id, 'path', a.path)
  from public.share_assets a
  where a.id = p_id;
$$;
revoke execute on function public.share_asset_status(uuid) from public;
grant execute on function public.share_asset_status(uuid) to anon, authenticated;

-- ---------- Fonksyon worker a sèlman ----------
-- Pran pwochen travay la (oswa yon travay ki bloke depi plis pase 10 minit)
create or replace function public.claim_share_job()
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  j record;
  s record;
begin
  if not public.is_share_worker() then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  select * into j
  from public.share_assets
  where status = 'queued'
     or (status = 'rendering' and claimed_at < now() - interval '10 minutes')
  order by created_at
  limit 1
  for update skip locked;
  if not found then
    return null;
  end if;

  select so.title, so.cover_path, so.audio_path, so.duration_seconds, so.share_slug, a.display_name
    into s
  from public.songs so join public.profiles a on a.id = so.artist_id
  where so.id = j.song_id;
  if not found then
    update public.share_assets set status = 'stale', finished_at = now() where id = j.id;
    return null;
  end if;

  update public.share_assets
  set status = 'rendering', claimed_at = now(), attempts = attempts + 1
  where id = j.id;

  return jsonb_build_object(
    'id', j.id, 'song_id', j.song_id, 'kind', j.kind, 'cache_key', j.cache_key,
    'start_seconds', j.start_seconds, 'length_seconds', j.length_seconds,
    'title', s.title, 'artist', s.display_name, 'cover_path', s.cover_path, 'audio_path', s.audio_path,
    'duration_seconds', s.duration_seconds, 'share_slug', s.share_slug, 'attempts', j.attempts + 1);
end;
$$;
revoke execute on function public.claim_share_job() from public, anon;
grant execute on function public.claim_share_job() to authenticated;

-- Retounen false si travay la pa t ankò "rendering" (egz. vin stale): worker a efase fichye a
create or replace function public.finish_share_job(p_id uuid, p_path text, p_bytes bigint)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_share_worker() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_path is null or p_path !~ '^[0-9a-f-]{36}/[0-9a-f]{32}\.mp4$' then
    raise exception 'bad path';
  end if;
  update public.share_assets
  set status = 'ready', path = p_path, bytes = p_bytes, error = null, finished_at = now()
  where id = p_id and status = 'rendering';
  return found;
end;
$$;
revoke execute on function public.finish_share_job(uuid, text, bigint) from public, anon;
grant execute on function public.finish_share_job(uuid, text, bigint) to authenticated;

-- Echèk: re-eseye jiska 3 fwa, apre sa "failed"
create or replace function public.fail_share_job(p_id uuid, p_error text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_share_worker() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  update public.share_assets
  set status      = case when attempts >= 3 then 'failed' else 'queued' end,
      error       = left(p_error, 500),
      claimed_at  = null,
      finished_at = case when attempts >= 3 then now() end
  where id = p_id and status = 'rendering';
end;
$$;
revoke execute on function public.fail_share_job(uuid, text) from public, anon;
grant execute on function public.fail_share_job(uuid, text) to authenticated;

-- Videyo pou efase: ansyen vèsyon (stale) depi 7 jou, oswa chante a efase
create or replace function public.share_cleanup_list(p_limit integer default 50)
returns table (id uuid, path text)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_share_worker() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  return query
  select a.id, a.path
  from public.share_assets a
  where (a.status = 'stale' and a.finished_at < now() - interval '7 days')
     or (a.song_id is null and a.status <> 'rendering')
  order by a.finished_at nulls first
  limit least(greatest(p_limit, 1), 200);
end;
$$;
revoke execute on function public.share_cleanup_list(integer) from public, anon;
grant execute on function public.share_cleanup_list(integer) to authenticated;

-- Efase liy lan AVAN fichye a: si l retounen true, worker a ka efase fichye a san danje
create or replace function public.forget_share_asset(p_id uuid)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_share_worker() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  delete from public.share_assets
  where id = p_id
    and ((status = 'stale' and finished_at < now() - interval '7 days') or (song_id is null and status <> 'rendering'));
  return found;
end;
$$;
revoke execute on function public.forget_share_asset(uuid) from public, anon;
grant execute on function public.forget_share_asset(uuid) to authenticated;

-- ---------- 4. Bucket "share" ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('share', 'share', true, 52428800, array['video/mp4'])
on conflict (id) do nothing;

drop policy if exists "Worker ekri videyo pataj" on storage.objects;
create policy "Worker ekri videyo pataj"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'share' and (select public.is_share_worker()));

drop policy if exists "Worker ranplase videyo pataj" on storage.objects;
create policy "Worker ranplase videyo pataj"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'share' and (select public.is_share_worker()))
  with check (bucket_id = 'share' and (select public.is_share_worker()));

drop policy if exists "Worker efase videyo pataj" on storage.objects;
create policy "Worker efase videyo pataj"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'share' and (select public.is_share_worker()));

-- ---------- 5. Vizit lyen kout yo (pa jou, pa sous, san done pèsonèl) ----------
create table if not exists public.share_visits (
  song_id uuid not null references public.songs (id) on delete cascade,
  source  text not null check (source in ('tiktok', 'instagram', 'whatsapp', 'facebook', 'other', 'direct')),
  day     date not null,
  visits  integer not null default 0 check (visits >= 0),
  primary key (song_id, source, day)
);
alter table public.share_visits enable row level security;   -- pa gen policy: li sèlman nan artist_share_sources

-- /s/<slug>?src=... rele sa. Retounen ID chante a (null si lyen an pa egziste).
create or replace function public.record_share_visit(p_slug text, p_source text)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_song uuid;
  v_src  text := coalesce(public.normalize_share_source(p_source), 'direct');
begin
  if p_slug is null or p_slug !~ '^[A-Za-z0-9]{7}$' then
    return null;
  end if;
  select s.id into v_song
  from public.songs s join public.profiles a on a.id = s.artist_id
  where s.share_slug = p_slug and s.archived_at is null and a.archived_at is null;
  if v_song is null then
    return null;
  end if;
  -- Pa plis pase 5000 vizit konte pa èdtan pou yon chante (anpeche moun gonfle chif yo)
  if public.tracking_allowed('share-visit:' || v_song::text, 5000, 3600) then
    insert into public.share_visits (song_id, source, day, visits)
    values (v_song, v_src, (now() at time zone 'America/Port-au-Prince')::date, 1)
    on conflict (song_id, source, day) do update set visits = public.share_visits.visits + 1;
  end if;
  return v_song;
end;
$$;
revoke execute on function public.record_share_visit(text, text) from public;
grant execute on function public.record_share_visit(text, text) to anon, authenticated;

-- ---------- 6. Sous yon ekout ----------
alter table public.song_plays
  add column if not exists source text check (source in ('tiktok', 'instagram', 'whatsapp', 'facebook', 'other'));
create index if not exists song_plays_artist_source_idx on public.song_plays (artist_id, started_at) where source is not null;

-- start_play jwenn yon 3yèm paramèt (opsyonèl). Ansyen apèl ak 2 paramèt yo kontinye mache.
drop function if exists public.start_play(uuid, uuid);
create function public.start_play(p_song_id uuid, p_visitor uuid default null, p_source text default null)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_id  uuid;
  v_uid uuid := auth.uid();
  v_ip  text := public.request_ip_hash();
  v_key text := coalesce(v_uid::text, p_visitor::text, v_ip);
begin
  -- At most 300 play starts per hour per account (visitors: per device)
  if v_key is not null and not public.tracking_allowed('start:' || v_key, 300, 3600) then
    return null;
  end if;
  insert into public.song_plays (song_id, artist_id, user_id, visitor_id, device_id, ip_hash, source)
  select s.id, s.artist_id, v_uid,
         case when v_uid is null then p_visitor end,
         p_visitor,
         v_ip,
         public.normalize_share_source(p_source)
  from public.songs s
  where s.id = p_song_id
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function public.start_play(uuid, uuid, text) to anon, authenticated;

-- ---------- 7. "Kote moun k ap koute w yo soti" (pwòp chante atis la sèlman) ----------
create or replace function public.artist_share_sources(p_days integer default 30)
returns table (source text, visits bigint, plays bigint, valid_streams bigint)
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_days  integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_since timestamptz := now() - make_interval(days => v_days);
  v_day   date := (now() at time zone 'America/Port-au-Prince')::date - v_days;
begin
  if v_uid is null then
    return;
  end if;
  return query
  with src(source) as (
    values ('tiktok'), ('instagram'), ('whatsapp'), ('facebook'), ('other'), ('direct')
  ),
  v as (
    select sv.source, sum(sv.visits)::bigint as n
    from public.share_visits sv join public.songs s on s.id = sv.song_id
    where s.artist_id = v_uid and sv.day > v_day
    group by sv.source
  ),
  p as (
    select sp.source, count(*)::bigint as n
    from public.song_plays sp
    where sp.artist_id = v_uid and sp.source is not null and sp.started_at >= v_since
    group by sp.source
  ),
  vs as (
    select sp.source, count(*)::bigint as n
    from public.valid_streams w join public.song_plays sp on sp.id = w.play_id
    where w.artist_id = v_uid and w.status = 'valid' and sp.source is not null and sp.started_at >= v_since
    group by sp.source
  )
  select src.source, coalesce(v.n, 0), coalesce(p.n, 0), coalesce(vs.n, 0)
  from src
  left join v  on v.source  = src.source
  left join p  on p.source  = src.source
  left join vs on vs.source = src.source;
end;
$$;
revoke execute on function public.artist_share_sources(integer) from public, anon;
grant execute on function public.artist_share_sources(integer) to authenticated;
