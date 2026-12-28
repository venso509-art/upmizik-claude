-- Sekirite ekout vizitè yo, pati 2:
-- 1. IPv6: tout adrès ki soti nan menm koneksyon an (blòk /64) konte tankou yon sèl rezo,
--    pou yon moun pa ka chanje adrès pou l jwenn yon nouvo limit.
-- 2. Limit pa chante a vin 25 pa rezo chak èdtan (olye 100 pa jou): si yon moun mechan
--    epwize l sou chante yon rival, vrè fanatik yo bloke yon èdtan sèlman.
-- Moun ki konekte yo pa touche: toujou maks 5 pa moun, pa chante, pa jou.

create or replace function public.request_ip_hash()
returns text
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_headers json;
  v_ip      text;
  v_inet    inet;
begin
  begin
    v_headers := current_setting('request.headers', true)::json;
  exception when others then
    return null;
  end;
  v_ip := coalesce(nullif(v_headers ->> 'cf-connecting-ip', ''), split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1));
  v_ip := nullif(trim(v_ip), '');
  if v_ip is null then
    return null;
  end if;

  -- IPv4 ki kache nan yon adrès IPv6 (::ffff:1.2.3.4) = menm IPv4 la
  v_ip := regexp_replace(v_ip, '^::ffff:(\d+\.\d+\.\d+\.\d+)$', '\1', 'i');

  begin
    v_inet := v_ip::inet;
  exception when others then
    return md5('upmizik-plays:' || v_ip); -- adrès pa valid: menm jan ak anvan
  end;

  -- IPv6: yon sèl koneksyon gen tout yon blòk /64 adrès; konte l tankou yon sèl
  if family(v_inet) = 6 then
    return md5('upmizik-plays:' || network(set_masklen(v_inet, 64))::text);
  end if;
  return md5('upmizik-plays:' || host(v_inet));
end;
$$;
revoke execute on function public.request_ip_hash() from public, anon, authenticated;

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

  -- Vizitè: bloke tout ekout menm rezo a youn apre lòt, pou limit rezo yo pa ka depase
  -- ak plizyè ekout paralèl. (Toujou pran kadna rezo a AVAN kadna moun nan: menm lòd = pa gen blokaj.)
  if new.user_id is null and new.ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('listen-ip:' || new.ip_hash, 0));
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

    -- 5. Vizitè: maks 25 ekout pa rezo, pa chante, chak èdtan (fenèt k ap glise).
    -- Yon atak sou rezo pataje a (Digicel/Natcom) bloke yon èdtan sèlman, pa tout jounen an.
    select count(*) into v_n from public.song_plays p
    where p.ip_hash = new.ip_hash and p.user_id is null and p.listen_counted
      and p.song_id = new.song_id
      and p.started_at > new.started_at - interval '1 hour';
    if v_n >= 25 then
      return null;
    end if;
  end if;

  update public.song_plays set listen_counted = true where id = new.id;
  update public.songs set listen_count = listen_count + 1 where id = new.song_id;
  return null;
end;
$function$;
