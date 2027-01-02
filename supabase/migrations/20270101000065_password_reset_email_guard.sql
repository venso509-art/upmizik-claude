-- =====================================================================
-- SEKIRITE: log_password_reset_email
-- Anvan: nenpòt moun (menm san kont) te ka rele fonksyon an ak imèl yon lòt moun,
-- epi anile kòd WhatsApp moun sa a san okenn imèl pa t pati.
-- Kounye a: fonksyon an fè yon bagay sèlman si Supabase fenk voye yon imèl
-- "chanje modpas" bay kont sa a (auth.users.recovery_sent_at nan 5 dènye minit yo).
-- Konsa, ansyen kòd WhatsApp la anile sèlman lè moun nan gen yon kòd imèl ki valab.
-- =====================================================================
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
  select u.id into v_user from auth.users u
  where lower(u.email) = v_email
    and u.recovery_sent_at > now() - interval '5 minutes';
  if v_user is null then return; end if;

  update public.password_resets set status = 'cancelled'
  where user_id = v_user and status in ('pending', 'sent');

  if (select count(*) from public.password_reset_emails where user_id = v_user and created_at > now() - interval '24 hours') >= 10 then
    return;
  end if;
  insert into public.password_reset_emails (user_id, email) values (v_user, v_email);
end;
$$;

revoke execute on function public.log_password_reset_email(text) from public;
grant execute on function public.log_password_reset_email(text) to anon, authenticated;
