-- =====================================================================
-- Pataj videyo, faz 4: se atis ki mèt chante a (oswa yon admin) sèlman
-- 1. request_share_asset: sèlman mèt chante a oswa admin ka mande yon videyo
--    (ansyen fonksyon an vin "share_request_internal", pèsonn pa ka rele l dirèkteman).
-- 2. share_settings(): atis la wè lyen kout, switch pataj la ak moman videyo a kòmanse.
-- 3. set_share_settings(): atis la limen/fèmen pataj la epi chwazi moman an.
-- 4. Worker a ka "wè" fichye nan bucket "share" (Storage bezwen sa pou l efase yo).
-- =====================================================================

-- ---------- 1. Mèt chante a sèlman ----------
do $$
begin
  if to_regprocedure('public.share_request_internal(uuid, text)') is null then
    alter function public.request_share_asset(uuid, text) rename to share_request_internal;
  end if;
end;
$$;
revoke execute on function public.share_request_internal(uuid, text) from public, anon, authenticated;

create or replace function public.share_is_owner(p_song_id uuid)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
     and (exists (select 1 from public.songs where id = p_song_id and artist_id = (select auth.uid()))
          or public.is_admin());
$$;
revoke execute on function public.share_is_owner(uuid) from public, anon;
grant execute on function public.share_is_owner(uuid) to authenticated;

-- status: ready | queued | rendering | failed | disabled | rate_limited | busy | not_found | forbidden
create or replace function public.request_share_asset(p_song_id uuid, p_kind text)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.share_is_owner(p_song_id) then
    return jsonb_build_object('status', 'forbidden');
  end if;
  return public.share_request_internal(p_song_id, p_kind);
end;
$$;
revoke execute on function public.request_share_asset(uuid, text) from public, anon;
grant execute on function public.request_share_asset(uuid, text) to authenticated;

-- ---------- 2. Paramèt pataj yon chante ----------
create or replace function public.share_settings(p_song_id uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  s record;
begin
  if not public.share_is_owner(p_song_id) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  select so.share_slug, so.share_enabled, so.highlight_start_seconds, so.duration_seconds,
         so.archived_at is null and a.archived_at is null as public_song
    into s
  from public.songs so join public.profiles a on a.id = so.artist_id
  where so.id = p_song_id;
  return jsonb_build_object(
    'slug', s.share_slug,
    'enabled', s.share_enabled,
    'highlight', s.highlight_start_seconds,
    'duration', s.duration_seconds,
    'public', s.public_song,
    'start15', public.share_clip_start(s.duration_seconds, s.highlight_start_seconds, 15),
    'start30', public.share_clip_start(s.duration_seconds, s.highlight_start_seconds, 30));
end;
$$;
revoke execute on function public.share_settings(uuid) from public, anon;
grant execute on function public.share_settings(uuid) to authenticated;

-- p_highlight: segonn kote videyo a kòmanse (null = règ default la: 0:30)
create or replace function public.set_share_settings(p_song_id uuid, p_enabled boolean, p_highlight integer)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  v_dur integer;
begin
  if not public.share_is_owner(p_song_id) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_enabled is null then
    raise exception 'enabled is required';
  end if;
  select duration_seconds into v_dur from public.songs where id = p_song_id;
  if p_highlight is not null and (p_highlight < 0 or p_highlight > 7200
      or (v_dur is not null and p_highlight > greatest(v_dur - 1, 0))) then
    raise exception 'bad highlight';
  end if;

  update public.songs
  set share_enabled = p_enabled, highlight_start_seconds = p_highlight
  where id = p_song_id;

  return public.share_settings(p_song_id);
end;
$$;
revoke execute on function public.set_share_settings(uuid, boolean, integer) from public, anon;
grant execute on function public.set_share_settings(uuid, boolean, integer) to authenticated;

-- ---------- 4. Worker a ka li lis fichye "share" yo (pou l ka efase yo) ----------
drop policy if exists "Worker wè videyo pataj" on storage.objects;
create policy "Worker wè videyo pataj"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'share' and (select public.is_share_worker()));
