-- =====================================================================
-- KONT GOOGLE: non moun nan soti nan Google (full_name / name) lè l kreye kont li
-- ak "Kontinye ak Google". Avan sa, non an te pati anvan @ nan imèl la.
-- Rès fonksyon an pa chanje (menm vèsyon ak 20261219000000_members_v2.sql).
-- =====================================================================

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  is_artist  boolean := new.raw_user_meta_data ->> 'role' = 'artist';
  v_phone    text := nullif(trim(new.raw_user_meta_data ->> 'phone'), '');
  v_location text := left(nullif(trim(new.raw_user_meta_data ->> 'location'), ''), 100);
  v_ref      text := upper(nullif(trim(new.raw_user_meta_data ->> 'referral'), ''));
  v_member   uuid;
begin
  if is_artist and v_ref is not null then
    v_member := public.member_by_code(v_ref);
  end if;

  insert into public.profiles (id, display_name, role, status, location, referred_by_member_id)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
                  nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
                  nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
                  split_part(new.email, '@', 1)), 80),
    case when is_artist then 'artist'::public.user_role else 'listener'::public.user_role end,
    case when is_artist then 'pending'::public.account_status else 'approved'::public.account_status end,
    v_location,
    v_member
  );
  if is_artist then
    insert into public.artist_private (user_id, phone)
    values (new.id, case when char_length(v_phone) between 8 and 20 then v_phone end);
  end if;
  return new;
end;
$$;
