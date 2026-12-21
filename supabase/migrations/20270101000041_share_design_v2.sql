-- =====================================================================
-- Pataj videyo: nouvo design (kouvèti a nan mitan, kat fen san lyen)
-- Vèsyon design lan antre nan kle kach la: lè l chanje, ansyen videyo yo
-- vin "stale" (worker a efase yo apre 7 jou) e nouvo videyo fèt nan nouvo design lan.
-- =====================================================================

create or replace function public.share_cache_key(p_song_id uuid, p_kind text)
returns text
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_design constant integer := 2;   -- 2: design santre + kat fen "Al koute mizik sa a sou www.upmizik.com"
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
