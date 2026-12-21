-- Koreksyon 045: si yon moun kreye kont SAN voye okenn "role", is_artist te NULL
-- epi blokaj "Koutè: Google sèlman" an pa t mache. Kounye a is_artist = false nan ka sa a.
-- Sèl chanjman: coalesce(..., false) sou liy is_artist la.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  is_artist  boolean := coalesce(new.raw_user_meta_data ->> 'role' = 'artist', false);
  v_phone    text := nullif(trim(new.raw_user_meta_data ->> 'phone'), '');
  v_location text := left(nullif(trim(new.raw_user_meta_data ->> 'location'), ''), 100);
  v_ref      text := upper(nullif(trim(new.raw_user_meta_data ->> 'referral'), ''));
  v_member   uuid;
begin
  -- Koutè: Google sèlman
  if not is_artist and coalesce(new.raw_app_meta_data ->> 'provider', 'email') in ('email', 'phone') then
    raise exception 'Koutè yo kreye kont ak Google sèlman.' using errcode = 'P0001';
  end if;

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

