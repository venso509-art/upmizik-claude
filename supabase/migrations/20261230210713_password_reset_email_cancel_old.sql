-- Lè yon moun mande yon kòd pa imèl otomatik, ansyen demann WhatsApp/admin ki te aktif yo anile:
-- konsa se kòd imèl la sèlman ki mache, epi sit la pa melanje 2 kòd yo.
create or replace function public.log_password_reset_email(p_email text)
returns void
language plpgsql
volatile
security definer set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_user uuid;
begin
  select u.id into v_user from auth.users u where lower(u.email) = v_email;
  if v_user is null then return; end if;

  update public.password_resets set status = 'cancelled'
  where user_id = v_user and status in ('pending', 'sent');

  if (select count(*) from public.password_reset_emails where user_id = v_user and created_at > now() - interval '24 hours') >= 10 then
    return;
  end if;
  insert into public.password_reset_emails (user_id, email) values (v_user, v_email);
end;
$$;
