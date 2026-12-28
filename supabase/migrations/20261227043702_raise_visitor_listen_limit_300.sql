-- Chanjman sa a te aplike dirèkteman sou baz done a (27 desanm), san fichye nan pwojè a.
-- Fichye sa a rekipere l nan istwa migrasyon yo pou pwojè a ak baz done a rete menm jan.
CREATE OR REPLACE FUNCTION public.song_plays_count_listen()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_key text := public.play_listener_key(new);
  v_day date := (new.started_at at time zone 'America/Port-au-Prince')::date;
  v_n   integer;
begin
  if not new.is_real or old.is_real or new.listen_counted or v_key is null then
    return null;
  end if;

  -- 2. Atis la (oswa yon atis ki sou chante a) ak admin yo pa konte
  if new.user_id is not null and (
       exists (select 1 from public.songs s where s.id = new.song_id and s.artist_id = new.user_id)
    or exists (select 1 from public.song_artists a where a.song_id = new.song_id and a.artist_id = new.user_id)
    or exists (select 1 from public.profiles pr where pr.id = new.user_id and pr.is_admin)
  ) then
    return null;
  end if;

  -- Yon sèl kalkil alafwa pou menm moun + chante + jou (de ekout paralèl pa ka depase limit lan)
  perform pg_advisory_xact_lock(hashtextextended('listen:' || v_key || ':' || new.song_id::text || ':' || v_day::text, 0));

  -- 3. Maks 5 pa moun, pa chante, pa jou
  select count(*) into v_n from public.song_plays p
  where p.song_id = new.song_id and p.listen_counted
    and public.play_listener_key(p) = v_key
    and p.started_at >= (v_day::timestamp at time zone 'America/Port-au-Prince')
    and p.started_at <  ((v_day + 1)::timestamp at time zone 'America/Port-au-Prince');
  if v_n >= 5 then
    return null;
  end if;

  -- 4. Vizitè: maks 300 pa rezo chak èdtan (tout chante) — Digicel/Natcom mete anpil moun dèyè menm IP
  if new.user_id is null and new.ip_hash is not null then
    select count(*) into v_n from public.song_plays p
    where p.ip_hash = new.ip_hash and p.user_id is null and p.listen_counted
      and p.started_at > new.started_at - interval '1 hour';
    if v_n >= 300 then
      return null;
    end if;
  end if;

  update public.song_plays set listen_counted = true where id = new.id;
  update public.songs set listen_count = listen_count + 1 where id = new.song_id;
  return null;
end;
$function$;
