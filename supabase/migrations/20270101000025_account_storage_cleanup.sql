-- =====================================================================
-- NETWAYE FICHYE KONT KI EFASE YO
--  Lè admin nan siprime yon kont, fichye moun nan (odyo, afich, foto pwofil,
--  banyè, foto pòs, stati, pyès idantite manm) dwe efase nan stockage la tou.
--  - admin_account_files(user): lis fichye yon kont (anvan nou siprime l).
--  - admin_orphan_files(): fichye ki rete de kont ki te deja efase.
--  - Yon règ (policy) pou admin ka efase fichye sa yo atravè API stockage la.
--  Prèv peman yo (donation-proofs) PA ladan: yo rete pou kontabilite a.
-- =====================================================================

-- Bucket ki ka netwaye (pa gen donation-proofs, ads, promo-videos, contest)
create or replace function public.cleanup_buckets()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['audio', 'covers', 'avatars', 'banners', 'post-images', 'statuses', 'member-ids']::text[];
$$;

-- Fichye yon kont: sa li te monte, oswa sa ki nan dosye ki pote id li
drop function if exists public.admin_account_files(uuid);
create function public.admin_account_files(p_user uuid)
returns table (bucket text, path text)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Se sèlman admin ki ka wè fichye yon kont.' using errcode = '42501';
  end if;
  return query
    select o.bucket_id::text, o.name::text
    from storage.objects o
    where o.bucket_id = any (public.cleanup_buckets())
      and (coalesce(o.owner_id, o.owner::text) = p_user::text
           or (storage.foldername(o.name))[1] = p_user::text);
end;
$$;

-- Fichye òfelen: moun ki te monte yo pa egziste ankò
drop function if exists public.admin_orphan_files(int);
create function public.admin_orphan_files(p_limit int default 1000)
returns table (bucket text, path text, bytes bigint, created_at timestamptz)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Se sèlman admin ki ka wè fichye òfelen yo.' using errcode = '42501';
  end if;
  return query
    select o.bucket_id::text, o.name::text,
           coalesce((o.metadata ->> 'size')::bigint, 0), o.created_at
    from storage.objects o
    where o.bucket_id = any (public.cleanup_buckets())
      and coalesce(o.owner_id, o.owner::text) is not null
      and not exists (select 1 from auth.users u where u.id::text = coalesce(o.owner_id, o.owner::text))
      -- Sekirite: pa janm touche yon odyo yon chante toujou itilize
      and not exists (select 1 from public.songs s where o.bucket_id = 'audio' and s.audio_path = o.name)
    order by o.created_at
    limit greatest(1, least(coalesce(p_limit, 1000), 5000));
end;
$$;

revoke execute on function public.admin_account_files(uuid) from public, anon;
grant execute on function public.admin_account_files(uuid) to authenticated;
revoke execute on function public.admin_orphan_files(int) from public, anon;
grant execute on function public.admin_orphan_files(int) to authenticated;

-- Admin ka efase fichye nan bucket sa yo (API stockage la)
drop policy if exists "Admin netwaye fichye kont" on storage.objects;
create policy "Admin netwaye fichye kont" on storage.objects for delete to authenticated
  using (bucket_id = any (public.cleanup_buckets()) and (select public.is_admin()));
