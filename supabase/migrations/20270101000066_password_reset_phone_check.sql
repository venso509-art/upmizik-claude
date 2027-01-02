-- =====================================================================
-- /admin/modpas: NIMEWO KI SOU KONT LAN
-- Lè yon moun mande yon kòd modpas pa WhatsApp, se li menm ki tape nimewo a.
-- Fonksyon sa a bay admin nan nimewo telefòn ki anrejistre sou kont lan
-- (artist_private.phone), pou paj la ka konpare 2 nimewo yo epi avèti admin nan
-- lè yo pa menm. Se sèlman admin ki ka rele l.
-- =====================================================================
create or replace function public.admin_password_reset_phones(p_ids uuid[])
returns table (reset_id uuid, account_phone text)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Se sèlman admin ki ka fè sa';
  end if;

  return query
    select r.id, ap.phone::text
    from public.password_resets r
    left join public.artist_private ap on ap.user_id = r.user_id
    where r.id = any (p_ids);
end;
$$;

revoke execute on function public.admin_password_reset_phones(uuid[]) from public, anon;
grant execute on function public.admin_password_reset_phones(uuid[]) to authenticated;
