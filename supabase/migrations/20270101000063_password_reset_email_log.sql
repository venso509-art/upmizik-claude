-- =====================================================================
-- MODPAS BLIYE: KÒD PA IMÈL OTOMATIK (Supabase + Resend)
-- Supabase voye kòd la li menm bay imèl kont lan. Admin nan pa bezwen fè anyen:
-- tablo sa a la sèlman pou admin nan WÈ demann yo nan /admin/modpas (onglet "Imèl otomatik").
-- Pa gen kòd ladan l (kòd la rete nan Supabase Auth).
-- =====================================================================

create table public.password_reset_emails (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  email        text not null,
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);

create index password_reset_emails_created_idx on public.password_reset_emails (created_at desc);
create index password_reset_emails_user_idx on public.password_reset_emails (user_id, created_at desc);

alter table public.password_reset_emails enable row level security;

create policy "Admin wè demann modpas otomatik yo" on public.password_reset_emails
  for select to authenticated using (public.is_admin());

-- Sit la rele l apre Supabase fin voye imèl la. Imèl ki pa gen kont: anyen pa anrejistre.
create function public.log_password_reset_email(p_email text)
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
  -- Pa ranpli tablo a si yon moun peze bouton an plizyè fwa
  if (select count(*) from public.password_reset_emails where user_id = v_user and created_at > now() - interval '24 hours') >= 10 then
    return;
  end if;
  insert into public.password_reset_emails (user_id, email) values (v_user, v_email);
end;
$$;

revoke execute on function public.log_password_reset_email(text) from public;
grant execute on function public.log_password_reset_email(text) to anon, authenticated;

-- Moun nan fin chanje modpas li ak kòd imèl la (li konekte, kidonk auth.uid() se li)
create function public.complete_password_reset_email()
returns void
language sql
volatile
security definer set search_path = ''
as $$
  update public.password_reset_emails set completed_at = now()
  where id = (
    select id from public.password_reset_emails
    where user_id = auth.uid() and completed_at is null
    order by created_at desc limit 1
  );
$$;

revoke execute on function public.complete_password_reset_email() from public;
grant execute on function public.complete_password_reset_email() to authenticated;
