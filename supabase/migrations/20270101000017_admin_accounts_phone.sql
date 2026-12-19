-- =====================================================================
-- Kont yo (admin → Sekirite): montre telefòn pou TOUT kont yo, pa sèlman atis.
-- Telefòn nan chache nan lòd sa a:
--   1. dosye prive atis la (artist_private.phone)
--   2. fòm manm (members.phone)
--   3. telefòn kont Supabase la (auth.users.phone)
--   4. dènye nimewo WhatsApp moun nan te bay pou chanje modpas (password_resets)
-- Modpas yo toujou PA ladan.
-- =====================================================================

create or replace function public.admin_accounts(p_limit integer default 100)
returns table (
  id uuid,
  display_name text,
  role text,
  status text,
  email text,
  phone text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  email_confirmed boolean
)
language sql
stable
security definer set search_path = ''
as $$
  select p.id, p.display_name, p.role::text, p.status::text, u.email::text,
         coalesce(
           nullif(trim(ap.phone), ''),
           nullif(trim(m.phone), ''),
           nullif(trim(u.phone::text), ''),
           (select pr.contact
              from public.password_resets pr
             where pr.user_id = p.id and pr.contact_kind = 'whatsapp'
             order by pr.created_at desc
             limit 1)
         ),
         u.created_at, u.last_sign_in_at, u.email_confirmed_at is not null
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.artist_private ap on ap.user_id = p.id
  left join public.members m on m.user_id = p.id
  where public.is_admin()
  order by u.created_at desc
  limit least(greatest(p_limit, 1), 500);
$$;

revoke execute on function public.admin_accounts(integer) from public, anon;
grant execute on function public.admin_accounts(integer) to authenticated;
