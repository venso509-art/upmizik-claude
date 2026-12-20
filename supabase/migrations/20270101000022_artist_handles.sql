-- =====================================================================
-- AVANTAJ PRO: LYEN PWOFIL PA W  →  upmizik.com/@non
-- * Se atis Pro yo sèlman ki ka chwazi oswa chanje non an.
-- * Lè Pro a fini, lyen an KONTINYE mache (lyen ki deja pataje yo pa kase).
-- * Lèt miniskil, chif, pwen ak tirè anba (_), 3 a 30 karaktè. Chak non se pou yon sèl atis.
-- * Pou anpeche abi: yon atis ka chanje non l 3 fwa pa 30 jou.
-- =====================================================================

alter table public.profiles
  add column handle text unique check (handle ~ '^[a-z0-9](?:[a-z0-9._]{1,28})[a-z0-9]$'),
  add column handle_changed_at timestamptz[] not null default '{}';

-- Kolòn piblik (règ: chak nouvo kolòn profiles bezwen grant sa a)
grant select (handle) on public.profiles to anon, authenticated;

-- Pèsonn pa ka chanje non an dirèkteman (sèlman fonksyon an anba a)
create function public.profiles_handle_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and (new.handle is distinct from old.handle or new.handle_changed_at is distinct from old.handle_changed_at) then
    raise exception 'Sèvi ak paj Pwofil la pou chanje lyen ou';
  end if;
  return new;
end;
$$;

create trigger profiles_handle_guard
  before update on public.profiles
  for each row execute function public.profiles_handle_guard();

-- Non rezève (paj sit la, mo ofisyèl)
create function public.handle_reserved(p_handle text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_handle = any (array[
    'admin', 'administrator', 'upmizik', 'support', 'help', 'ed', 'sipo', 'plan', 'plans', 'pro', 'live', 'atis', 'artist',
    'chante', 'song', 'albom', 'album', 'sosyal', 'social', 'konekte', 'login', 'enskri', 'signup', 'dashboard', 'pwofil',
    'profile', 'api', 'www', 'mail', 'kredi', 'don', 'boost', 'manm', 'konkou', 'top', 'top3', 'top10', 'official', 'ofisyel',
    'moderator', 'staff', 'team', 'ekip', 'null', 'undefined', 'root', 'system'
  ]);
$$;

-- Atis Pro a chwazi oswa chanje lyen li (null = retire l)
create function public.set_my_handle(p_handle text)
returns text
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_handle text := nullif(lower(trim(coalesce(p_handle, ''))), '');
  v_old    text;
  v_recent integer;
begin
  if v_uid is null then
    raise exception 'Ou dwe konekte';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid and role = 'artist' and status = 'approved') then
    raise exception 'Se atis yo sèlman ki ka gen yon lyen pwofil';
  end if;
  if not public.is_pro(v_uid) then
    raise exception 'Lyen pwofil la se yon avantaj Atis Pro';
  end if;

  select handle into v_old from public.profiles where id = v_uid for update;
  if v_handle is not distinct from v_old then
    return v_old;
  end if;

  if v_handle is not null then
    v_handle := ltrim(v_handle, '@');
    if v_handle !~ '^[a-z0-9](?:[a-z0-9._]{1,28})[a-z0-9]$' then
      raise exception 'Lyen an dwe gen 3 a 30 karaktè: lèt, chif, pwen oswa _ (li pa ka kòmanse oswa fini ak pwen oswa _)';
    end if;
    if public.handle_reserved(v_handle) then
      raise exception 'Non sa a rezève. Chwazi yon lòt.';
    end if;
    if exists (select 1 from public.profiles where handle = v_handle and id <> v_uid) then
      raise exception 'Yon lòt atis deja pran non sa a.';
    end if;
  end if;

  select count(*) into v_recent
  from public.profiles p, unnest(p.handle_changed_at) as c(at)
  where p.id = v_uid and c.at > now() - interval '30 days';
  if v_old is not null and v_recent >= 3 then
    raise exception 'Ou chanje lyen ou 3 fwa nan 30 jou. Eseye ankò pita.';
  end if;

  update public.profiles
  set handle = v_handle,
      handle_changed_at = (select coalesce(array_agg(x), '{}') from unnest(handle_changed_at) as x where x > now() - interval '30 days') || now()
  where id = v_uid;

  return v_handle;
end;
$$;
grant execute on function public.set_my_handle(text) to authenticated;

-- Jwenn atis la apati lyen an (pou paj /@non)
create function public.artist_by_handle(p_handle text)
returns uuid
language sql
stable
security definer set search_path = ''
as $$
  select id from public.profiles
  where handle = lower(ltrim(trim(p_handle), '@')) and role = 'artist' and status = 'approved' and archived_at is null;
$$;
grant execute on function public.artist_by_handle(text) to anon, authenticated;
