-- Reels: atis la chwazi ki mizik bouton "Koute sou UpMizik" la voye moun.
-- 1. Nouvo kolòn reels.song_id (si mizik la efase, li tounen vid).
-- 2. reel_create aksepte p_song_id: se dwe yon mizik atis la menm, ki pa achive.

alter table public.reels add column song_id uuid references public.songs (id) on delete set null;
create index reels_song_idx on public.reels (song_id) where song_id is not null;

drop function public.reel_create(text, text, text, text[], boolean, text, numeric, numeric);
create function public.reel_create(
  p_secret text, p_video_id text, p_title text, p_hashtags text[],
  p_rights boolean, p_cover_path text default null,
  p_trim_start numeric default null, p_trim_end numeric default null,
  p_song_id uuid default null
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

  if p_song_id is not null and not exists (
    select 1 from public.songs where id = p_song_id and artist_id = v_uid and archived_at is null
  ) then
    raise exception 'Chwazi youn nan mizik pa w yo';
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

  insert into public.reels (artist_id, bunny_video_id, title, hashtags, cover_path, trim_start, trim_end, rights_confirmed_at, song_id)
  values (v_uid, lower(p_video_id), trim(p_title), v_tags, p_cover_path, p_trim_start, p_trim_end, now(), p_song_id)
  returning id into v_id;
  insert into public.reel_uploads_log (artist_id) values (v_uid);
  return v_id;
end;
$$;
revoke execute on function public.reel_create(text, text, text, text[], boolean, text, numeric, numeric, uuid) from public, anon;
grant execute on function public.reel_create(text, text, text, text[], boolean, text, numeric, numeric, uuid) to authenticated;
