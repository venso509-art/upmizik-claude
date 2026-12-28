-- REELS admin:
--  1. Admin ka efase imaj aperçu yon reel (sèlman nan dosye "<atis>/reels/" nan bucket covers),
--     pou yon reel admin efase pa kite imaj li piblik.
--  2. Lis reels siyale yo bay imaj aperçu atis la chwazi a (cover_path), pou admin wè sa fanatik yo wè.

create policy "Admin efase imaj aperçu reels"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'covers'
    and (storage.foldername(name))[2] = 'reels'
    and (select public.is_admin())
  );

drop function public.admin_reported_reels();
create function public.admin_reported_reels()
returns table (reel_id uuid, title text, artist_id uuid, artist_name text, bunny_video_id text, cover_path text,
               hidden_at timestamptz, reports bigint, last_report timestamptz, reasons text[])
language sql
stable
security definer set search_path = ''
as $$
  select r.id, r.title, r.artist_id, p.display_name, r.bunny_video_id, r.cover_path, r.hidden_at,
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
