-- =====================================================================
-- 2FA pou admin (kòd 6 chif nan aplikasyon Authenticator).
-- Depi yon admin aktive 2FA (yon faktè "verified"), is_admin() reponn NON
-- toutotan sesyon an pa nivo aal2 (sa vle di li poko tape kòd la apre modpas la).
-- Konsa TOUT fonksyon ak règ RLS admin yo pwoteje otomatikman, menm si yon moun
-- vòlè modpas la.
-- Admin ki poko aktive 2FA: pa gen chanjman (pou l pa bloke deyò anvan l aktive l).
-- =====================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  select coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false)
     and (
       coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
       or not exists (
         select 1 from auth.mfa_factors f
         where f.user_id = auth.uid() and f.status = 'verified'
       )
     );
$$;

grant execute on function public.is_admin() to anon, authenticated;
