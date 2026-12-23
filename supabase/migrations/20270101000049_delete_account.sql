-- =====================================================================
-- EFASE KONT MWEN (Google Play ak App Store egzije l)
-- Moun nan efase kont li li menm, sou paj /efase-kont.
--  - Done pèsonèl yo efase: non, foto, bio, lyen, kòmantè, like, abònman,
--    mesaj live, notifikasyon, sesyon, koneksyon Google.
--  - Atis: chante yo achive (yo pa parèt ankò).
--  - Tras lajan yo RETE, san non moun nan (achte, kado, stream peye, retrè):
--    kontablite a bezwen yo, e atis yo pa dwe pèdi lajan yo te touche.
--    (Règ konfidansyalite a deja di sa.)
--  - Atis ki gen yon retrè k ap tann, oswa $1+ ki poko retire: bloke,
--    pou li pa pèdi lajan l pa erè.
--  - Admin pa ka efase kont yo isit la.
-- =====================================================================

create or replace function public.delete_my_account(p_confirm text)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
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
      ('artist_daily_cards', 'artist_id'), ('artist_private', 'user_id')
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
$$;
revoke execute on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
