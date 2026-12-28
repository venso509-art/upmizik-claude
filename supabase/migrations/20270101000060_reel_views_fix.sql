-- =====================================================================
-- REELS: kontè vi a vin pi solid.
--  1. Limit yo kalkile dapre lè vi a KONTE (counted_at), pa lè videyo a te kòmanse:
--     pèsonn pa ka kòmanse anpil vi epi fè yo konte tout ansanm pita.
--  2. Yon vi dwe konfime nan 10 minit apre li kòmanse (olye 2 è).
--  3. Maks 300 kòmansman vi pa moun oswa pa rezo chak èdtan (menm jan ak ekout yo).
--  4. De kadna nan menm lòd ak ekout yo (rezo a anvan, moun nan apre): de vi paralèl
--     pa ka pase limit yo.
--  5. Vi ki pa janm konfime efase apre 1 jou.
-- =====================================================================

alter table public.reel_views add column counted_at timestamptz;
create index reel_views_counted_idx on public.reel_views (reel_id, counted_at desc) where counted;

create or replace function public.reel_view_start(p_reel uuid, p_visitor uuid default null)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_id  uuid;
  v_uid uuid := auth.uid();
  v_ip  text := public.request_ip_hash();
begin
  if not public.tracking_allowed('reel-view-start:' || coalesce(v_uid::text, v_ip, 'unknown'), 300, 3600) then
    return null;
  end if;
  if not exists (select 1 from public.reels where id = p_reel and status = 'ready' and hidden_at is null) then
    return null;
  end if;

  -- Ti netwayaj: vi ki pa janm konfime apre 1 jou
  delete from public.reel_views
  where id in (select id from public.reel_views where not counted and started_at < now() - interval '1 day' limit 200);

  insert into public.reel_views (reel_id, user_id, visitor_id, ip_hash)
  values (p_reel, v_uid, case when v_uid is null then p_visitor end, v_ip)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.reel_view_confirm(p_view uuid)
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
  if not found or now() - v.started_at < interval '3 seconds' or now() - v.started_at > interval '10 minutes' then
    return null;
  end if;
  if v.user_id is not null and exists (select 1 from public.reels r where r.id = v.reel_id and r.artist_id = v.user_id) then
    return null;
  end if;
  v_key := coalesce(v.user_id::text, 'v:' || v.visitor_id::text, 'ip:' || v.ip_hash);
  if v_key is null then
    return null;
  end if;

  -- Kadna yo: rezo a anvan (vizitè), epi moun nan; toujou nan menm lòd
  if v.user_id is null and v.ip_hash is not null then
    perform pg_advisory_xact_lock(hashtextextended('reel-view-ip:' || v.reel_id::text || ':' || v.ip_hash, 0));
  end if;
  perform pg_advisory_xact_lock(hashtextextended('reel-view:' || v.reel_id::text || ':' || v_key, 0));

  -- 1 vi pa moun (oswa aparèy) pa reel pa 24 è
  if exists (
    select 1 from public.reel_views p
    where p.reel_id = v.reel_id and p.counted and p.counted_at > now() - interval '24 hours'
      and coalesce(p.user_id::text, 'v:' || p.visitor_id::text, 'ip:' || p.ip_hash) = v_key
  ) then
    return null;
  end if;

  -- Vizitè: maks 25 vi pa rezo pa reel chak èdtan
  if v.user_id is null and v.ip_hash is not null then
    select count(*) into v_n from public.reel_views p
    where p.ip_hash = v.ip_hash and p.reel_id = v.reel_id and p.user_id is null and p.counted
      and p.counted_at > now() - interval '1 hour';
    if v_n >= 25 then
      return null;
    end if;
  end if;

  update public.reel_views set counted = true, counted_at = now() where id = v.id;
  update public.reels set view_count = view_count + 1 where id = v.reel_id returning view_count into v_cnt;
  return v_cnt;
end;
$$;
