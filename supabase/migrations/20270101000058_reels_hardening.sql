-- =====================================================================
-- REELS, sekirite (pati 2):
--  1. Limit 5 reels pa jou a konte nan yon jounal ki pa efase: efase yon reel pa bay yon plas ankò.
--  2. Efase yon reel pase pa sèvè a sèlman (sekrè REELS_SECRET), pou videyo a efase sou Bunny tou.
--  3. Lis videyo pou efase sou Bunny: kont efase, ak reels ki bloke (voye pa fini) apre 24 è.
--     Sèvè a pran lis la (reel_cleanup_take) epi li efase videyo yo sou Bunny.
--  4. "Efase kont mwen" efase reels, like, kòmantè ak siyalman reels moun nan tou.
-- =====================================================================

create table public.reel_uploads_log (
  artist_id  uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index reel_uploads_log_idx on public.reel_uploads_log (artist_id, created_at desc);
alter table public.reel_uploads_log enable row level security; -- pa gen règ: fonksyon yo sèlman

insert into public.reel_uploads_log (artist_id, created_at) select artist_id, created_at from public.reels;

create table public.reel_video_cleanup (
  video_id  text primary key,
  queued_at timestamptz not null default now()
);
alter table public.reel_video_cleanup enable row level security; -- pa gen règ: fonksyon yo sèlman

-- ---------- Kreye: konte nan jounal la ----------
create or replace function public.reel_create(p_secret text, p_video_id text, p_title text, p_hashtags text[] default '{}')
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

  insert into public.reels (artist_id, bunny_video_id, title, hashtags)
  values (v_uid, lower(p_video_id), trim(p_title), v_tags)
  returning id into v_id;
  insert into public.reel_uploads_log (artist_id) values (v_uid);
  return v_id;
end;
$$;

-- ---------- Efase: sèvè a sèlman ----------
drop function public.reel_delete(uuid);
create function public.reel_delete(p_secret text, p_reel uuid)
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
  return v_video;
end;
$$;
revoke execute on function public.reel_delete(text, uuid) from public, anon;
grant execute on function public.reel_delete(text, uuid) to authenticated;

-- ---------- Lis videyo pou efase sou Bunny (sèvè a pran l epi li efase yo) ----------
create function public.reel_cleanup_take(p_secret text)
returns setof text
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.reels_secret_ok(p_secret) then
    raise exception 'permission denied' using errcode = '42501';
  end if;

  -- Reels ki pa janm fin pare apre 24 è (voye a kanpe, videyo a echwe)
  insert into public.reel_video_cleanup (video_id)
  select bunny_video_id from public.reels
  where status <> 'ready' and created_at < now() - interval '24 hours'
  on conflict do nothing;
  delete from public.reels where status <> 'ready' and created_at < now() - interval '24 hours';

  return query
    delete from public.reel_video_cleanup
    where video_id in (select video_id from public.reel_video_cleanup order by queued_at limit 50)
    returning video_id;
end;
$$;
revoke execute on function public.reel_cleanup_take(text) from public, anon;
grant execute on function public.reel_cleanup_take(text) to anon, authenticated;

-- ---------- "Efase kont mwen" ak Reels yo ----------
CREATE OR REPLACE FUNCTION public.delete_my_account(p_confirm text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid       uuid := auth.uid();
  v_role      text;
  v_admin     boolean;
  v_available bigint;
  t           record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Ou dwe konekte.');
  end if;
  if coalesce(p_confirm, '') <> 'EFASE' then
    return jsonb_build_object('ok', false, 'error', 'Ekri EFASE pou konfime.');
  end if;

  select p.role::text, p.is_admin into v_role, v_admin from public.profiles p where p.id = v_uid;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Kont lan pa jwenn.');
  end if;
  if v_admin or exists (select 1 from public.admin_roles r where r.user_id = v_uid) then
    return jsonb_build_object('ok', false, 'error', 'Yon kont admin pa ka efase isit la.');
  end if;

  -- Atis: pa kite l pèdi lajan l
  if v_role = 'artist' then
    if exists (select 1 from public.withdrawals w where w.artist_id = v_uid and w.status in ('pending', 'approved')) then
      return jsonb_build_object('ok', false, 'error', 'Ou gen yon retrè k ap tann. Tann li fini anvan w efase kont ou.');
    end if;
    select b.available_micro into v_available from public.artist_balance_usd_unchecked(v_uid) b;
    if coalesce(v_available, 0) >= 1000000 then
      return jsonb_build_object('ok', false, 'error',
        format('Ou gen $%s ki poko retire. Fè yon retrè anvan, oswa ekri nou.', to_char(v_available / 1000000.0, 'FM999999990.00')));
    end if;
  end if;

  -- 0. Reels: videyo yo ale nan lis pou sèvè a efase yo sou Bunny, epi reels yo efase
  if to_regclass('public.reels') is not null then
    insert into public.reel_video_cleanup (video_id)
    select bunny_video_id from public.reels where artist_id = v_uid
    on conflict do nothing;
    delete from public.reels where artist_id = v_uid;
  end if;

  -- 1. Done pèsonèl (tab ki pa egziste yo sote)
  for t in
    select * from (values
      ('comment_likes', 'user_id'), ('comments', 'user_id'), ('song_likes', 'user_id'),
      ('post_likes', 'user_id'), ('status_likes', 'user_id'), ('status_replies', 'user_id'),
      ('status_views', 'user_id'), ('artist_follows', 'follower_id'), ('artist_follows', 'artist_id'),
      ('push_subscriptions', 'user_id'), ('notifications', 'user_id'),
      ('live_messages', 'user_id'), ('live_like_counts', 'user_id'), ('live_viewers', 'user_id'),
      ('live_guests', 'user_id'), ('live_thanks', 'user_id'),
      ('like_notify_log', 'liker_id'), ('like_notify_log', 'owner_id'),
      ('password_resets', 'user_id'), ('account_security', 'user_id'), ('login_events', 'user_id'),
      ('newsletter_subscribers', 'user_id'), ('posts', 'artist_id'), ('artist_statuses', 'artist_id'),
      ('artist_daily_cards', 'artist_id'), ('artist_private', 'user_id'),
      ('reel_likes', 'user_id'), ('reel_comments', 'user_id'), ('reel_reports', 'user_id')
    ) as x(tbl, col)
  loop
    if to_regclass('public.' || t.tbl) is not null then
      execute format('delete from public.%I where %I = $1', t.tbl, t.col) using v_uid;
    end if;
  end loop;

  -- 2. Atis: chante yo pa parèt ankò (dosye lajan yo rete)
  update public.songs set archived_at = coalesce(archived_at, now()) where artist_id = v_uid;

  -- 3. Pwofil la vin anonim
  update public.profiles set
    display_name = 'Kont efase',
    avatar_url = null, bio = null, location = null, influences = null, vision = null,
    youtube_url = null, instagram_url = null, donation_url = null, banner_url = null,
    tiktok_url = null, whatsapp_url = null, handle = null, handle_changed_at = '{}',
    featured_song_id = null, next_live_at = null, next_live_title = null,
    is_boosted = false, boost_expires_at = null,
    archived_at = coalesce(archived_at, now())
  where id = v_uid;

  -- 4. Koneksyon an: dekonekte toupatou, retire Google, imèl la disparèt, kont lan bloke
  delete from auth.sessions where user_id = v_uid;
  delete from auth.mfa_factors where user_id = v_uid;
  delete from auth.identities where user_id = v_uid;
  update auth.users set
    email = 'efase-' || v_uid::text || '@deleted.invalid',
    phone = null,
    encrypted_password = '',
    raw_user_meta_data = '{}'::jsonb,
    banned_until = 'infinity'
  where id = v_uid;

  return jsonb_build_object('ok', true);
end;
$function$;
