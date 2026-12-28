-- =====================================================================
-- REELS: videyo kout (jiska 60 s) atis Pro yo mete, tankou TikTok.
--  * Videyo yo sere sou Bunny Stream (pa sou Supabase): isit la se enfòmasyon yo sèlman.
--  * Sèlman atis Pro (apwouve) ka mete reel; maks 5 pa jou.
--  * Reel la parèt touswit lè Bunny fin prepare l; moun ka siyale l, admin ka kache l.
--  * Like, kòmantè, pataj. Kado yo pase pa send_artist_gift (menm règ ak kado sou pwofil la).
--  * Kliyan yo pa ka ekri dirèkteman nan tablo yo: tout pase pa fonksyon ki tcheke règ yo.
-- =====================================================================

create table public.reels (
  id               uuid primary key default gen_random_uuid(),
  artist_id        uuid not null references public.profiles (id) on delete cascade,
  bunny_video_id   text not null unique check (bunny_video_id ~ '^[0-9a-f-]{36}$'),
  title            text not null check (char_length(trim(title)) between 1 and 150),
  hashtags         text[] not null default '{}' check (cardinality(hashtags) <= 10),
  status           text not null default 'uploading' check (status in ('uploading', 'processing', 'ready', 'failed')),
  duration_seconds integer check (duration_seconds between 0 and 600),
  width            integer,
  height           integer,
  like_count       integer not null default 0 check (like_count >= 0),
  comment_count    integer not null default 0 check (comment_count >= 0),
  share_count      integer not null default 0 check (share_count >= 0),
  hidden_at        timestamptz,
  created_at       timestamptz not null default now()
);

create index reels_feed_idx on public.reels (created_at desc) where status = 'ready' and hidden_at is null;
create index reels_artist_idx on public.reels (artist_id, created_at desc);
create index reels_hashtags_idx on public.reels using gin (hashtags);

alter table public.reels enable row level security;

-- Tout moun wè reels ki pare e ki pa kache; atis la wè pa l yo; admin wè tout.
create policy "Reels vizib"
  on public.reels for select
  using (
    (status = 'ready' and hidden_at is null
      and exists (select 1 from public.profiles p where p.id = reels.artist_id and p.archived_at is null))
    or artist_id = (select auth.uid())
    or (select public.is_admin())
  );

revoke insert, update, delete on public.reels from anon, authenticated;

-- ---------- Like ----------
create table public.reel_likes (
  reel_id    uuid not null references public.reels (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
create index reel_likes_user_idx on public.reel_likes (user_id);

alter table public.reel_likes enable row level security;
create policy "Like reels vizib" on public.reel_likes for select
  using ((select auth.uid()) = user_id or exists (select 1 from public.reels r where r.id = reel_likes.reel_id));
create policy "Like pwòp tèt ou" on public.reel_likes for insert to authenticated
  with check ((select auth.uid()) = user_id
    and exists (select 1 from public.reels r where r.id = reel_id and r.status = 'ready' and r.hidden_at is null));
create policy "Retire pwòp like ou" on public.reel_likes for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ---------- Kòmantè ----------
create table public.reel_comments (
  id         uuid primary key default gen_random_uuid(),
  reel_id    uuid not null references public.reels (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  body       text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index reel_comments_reel_idx on public.reel_comments (reel_id, created_at desc);
create index reel_comments_user_idx on public.reel_comments (user_id);

alter table public.reel_comments enable row level security;
create policy "Kòmantè reels vizib" on public.reel_comments for select
  using (exists (select 1 from public.reels r where r.id = reel_comments.reel_id));
create policy "Ekri kòmantè sou reel" on public.reel_comments for insert to authenticated
  with check ((select auth.uid()) = user_id
    and exists (select 1 from public.reels r where r.id = reel_id and r.status = 'ready' and r.hidden_at is null));
create policy "Efase pwòp kòmantè oswa kòmantè sou pwòp reel" on public.reel_comments for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (select 1 from public.reels r where r.id = reel_comments.reel_id and r.artist_id = (select auth.uid()))
    or (select public.is_admin())
  );

-- ---------- Siyalman ----------
create table public.reel_reports (
  reel_id    uuid not null references public.reels (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  reason     text check (char_length(reason) <= 300),
  created_at timestamptz not null default now(),
  primary key (reel_id, user_id)
);
alter table public.reel_reports enable row level security;
create policy "Siyale yon reel" on public.reel_reports for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Admin wè siyalman yo" on public.reel_reports for select
  using ((select public.is_admin()));

-- ---------- Kontè like ak kòmantè (trigger) ----------
create function public.reel_counts_trigger()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if tg_table_name = 'reel_likes' then
    update public.reels set like_count = greatest(like_count + case when tg_op = 'INSERT' then 1 else -1 end, 0)
    where id = coalesce(new.reel_id, old.reel_id);
  else
    update public.reels set comment_count = greatest(comment_count + case when tg_op = 'INSERT' then 1 else -1 end, 0)
    where id = coalesce(new.reel_id, old.reel_id);
  end if;
  return null;
end;
$$;

create trigger reel_likes_count after insert or delete on public.reel_likes
  for each row execute function public.reel_counts_trigger();
create trigger reel_comments_count after insert or delete on public.reel_comments
  for each row execute function public.reel_counts_trigger();

-- ---------- Sekrè sèvè a ----------
-- Se sèvè sit la sèlman ki ka kreye yon reel oswa di l "pare" (apre li tcheke Bunny):
-- li voye sekrè REELS_SECRET la (Coolify). Sekrè a mete nan app_secrets apa, pa nan fichye sa a.
create function public.reels_secret_ok(p_secret text)
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select exists (select 1 from public.app_secrets where key = 'reels' and value = p_secret and char_length(p_secret) >= 32);
$$;
revoke execute on function public.reels_secret_ok(text) from public, anon, authenticated;

-- ---------- Kreye yon reel (sèvè a rele l apre li fin kreye videyo a sou Bunny) ----------
create function public.reel_create(p_secret text, p_video_id text, p_title text, p_hashtags text[] default '{}')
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
  if (select count(*) from public.reels where artist_id = v_uid and created_at > now() - interval '24 hours') >= 5 then
    raise exception 'Ou rive nan limit 5 reels pa jou a';
  end if;

  -- Hashtags: san #, lèt miniskil, san doub, maks 10, chak 1-40 karaktè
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
  return v_id;
end;
$$;
revoke execute on function public.reel_create(text, text, text, text[]) from public, anon;
grant execute on function public.reel_create(text, text, text, text[]) to authenticated;

-- ---------- Mete eta videyo a ajou (sèvè a tcheke Bunny anvan, pou pwòp reel atis la) ----------
create function public.reel_set_status(p_secret text, p_reel uuid, p_status text, p_duration integer default null, p_width integer default null, p_height integer default null)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.reels_secret_ok(p_secret) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if p_status not in ('processing', 'ready', 'failed') then
    raise exception 'Eta sa a pa valid';
  end if;
  if p_status = 'ready' and (p_duration is null or p_duration not between 1 and 60) then
    raise exception 'Videyo a dwe dire 60 segonn oswa mwens';
  end if;
  update public.reels
  set status = p_status,
      duration_seconds = coalesce(p_duration, duration_seconds),
      width = coalesce(p_width, width),
      height = coalesce(p_height, height)
  where id = p_reel and artist_id = auth.uid() and status <> 'ready';
end;
$$;
revoke execute on function public.reel_set_status(text, uuid, text, integer, integer, integer) from public, anon;
grant execute on function public.reel_set_status(text, uuid, text, integer, integer, integer) to authenticated;

-- ---------- Efase pwòp reel (retounen id Bunny a pou sèvè a efase videyo a tou) ----------
create function public.reel_delete(p_reel uuid)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  v_video text;
begin
  delete from public.reels
  where id = p_reel and (artist_id = auth.uid() or public.is_admin())
  returning bunny_video_id into v_video;
  return v_video;
end;
$$;
revoke execute on function public.reel_delete(uuid) from public, anon;
grant execute on function public.reel_delete(uuid) to authenticated;

-- ---------- Pataj: ka sèlman ajoute 1 ----------
create function public.reel_record_share(p_reel uuid)
returns integer
language sql
security definer set search_path = ''
as $$
  update public.reels set share_count = share_count + 1
  where id = p_reel and status = 'ready' and hidden_at is null
  returning share_count;
$$;
revoke execute on function public.reel_record_share(uuid) from public;
grant execute on function public.reel_record_share(uuid) to anon, authenticated;

-- ---------- Admin: reels ki siyale, kache / montre ----------
create function public.admin_reported_reels()
returns table (reel_id uuid, title text, artist_id uuid, artist_name text, bunny_video_id text,
               hidden_at timestamptz, reports bigint, last_report timestamptz, reasons text[])
language sql
stable
security definer set search_path = ''
as $$
  select r.id, r.title, r.artist_id, p.display_name, r.bunny_video_id, r.hidden_at,
         count(rr.*), max(rr.created_at), array_remove(array_agg(rr.reason order by rr.created_at desc), null)
  from public.reels r
  join public.reel_reports rr on rr.reel_id = r.id
  join public.profiles p on p.id = r.artist_id
  where public.is_admin()
  group by r.id, p.display_name
  order by max(rr.created_at) desc
  limit 200;
$$;
revoke execute on function public.admin_reported_reels() from public, anon;
grant execute on function public.admin_reported_reels() to authenticated;

create function public.admin_set_reel_hidden(p_reel uuid, p_hidden boolean)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  update public.reels set hidden_at = case when p_hidden then now() else null end where id = p_reel;
end;
$$;
revoke execute on function public.admin_set_reel_hidden(uuid, boolean) from public, anon;
grant execute on function public.admin_set_reel_hidden(uuid, boolean) to authenticated;
