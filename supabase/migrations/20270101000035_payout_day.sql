-- =====================================================================
-- PAYOUTS PHASE 6 (manual mode): payout day
--  The 15th of each month is payout day (owner's decision: the default, not a
--  lock; paying another day stays possible). From the 15th at 08:00 Haiti time,
--  the 15-minute job sends the finance admins ONE reminder per month with what is
--  waiting: approved withdrawals to pay, withdrawals still to approve, and
--  collaborators who reached the minimum.
--  Payments themselves stay manual (MonCash/NatCash app + reference). The MonCash
--  API comes later, sandbox first, and is never switched to live without the owner.
-- =====================================================================

create table if not exists public.payout_day_reminders (
  month   date primary key check (month = date_trunc('month', month)::date),
  sent_at timestamptz not null default now(),
  summary jsonb not null default '{}'
);
alter table public.payout_day_reminders enable row level security;
-- No policies: written by the job only.

-- What is waiting to be paid (shared by the reminder and the admin page)
create or replace function public.payout_day_summary_unchecked()
returns jsonb
language sql
stable
security definer set search_path = ''
as $$
  with s as (select min_withdrawal_micro as min from public.payout_settings where id),
  w as (
    select count(*) filter (where status = 'approved') as approved_n,
           coalesce(sum(amount_micro) filter (where status = 'approved'), 0) as approved_micro,
           count(*) filter (where status = 'pending') as pending_n,
           coalesce(sum(amount_micro) filter (where status = 'pending'), 0) as pending_micro
    from public.withdrawals where status in ('pending', 'approved')
  ),
  c as (
    select count(*) as n, coalesce(sum(due), 0) as micro from (
      select sum(b.balance_micro) as due
      from public.collaborator_stream_split_balances() b
      group by b.owner_id, lower(trim(b.name)), regexp_replace(coalesce(b.phone, ''), '\D', '', 'g'), coalesce(b.method, '')
      having sum(b.balance_micro) >= (select min from s) and min(b.phone) is not null and min(b.method) is not null
    ) x
  )
  select jsonb_build_object(
    'approved_n', w.approved_n, 'approved_micro', w.approved_micro,
    'pending_n', w.pending_n, 'pending_micro', w.pending_micro,
    'collaborators_n', c.n, 'collaborators_micro', c.micro)
  from w, c;
$$;
revoke execute on function public.payout_day_summary_unchecked() from public, anon, authenticated;

create or replace function public.admin_payout_day_summary()
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return public.payout_day_summary_unchecked();
end;
$$;
revoke execute on function public.admin_payout_day_summary() from public, anon;
grant execute on function public.admin_payout_day_summary() to authenticated;

-- One reminder per month, from the 15th 08:00 Haiti time
create or replace function public.send_payout_day_reminder()
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
  v_local timestamp := now() at time zone 'America/Port-au-Prince';
  v_month date := date_trunc('month', v_local)::date;
  v_sum   jsonb;
  v_new   integer;
  a       record;
  fmt     text := 'FM999G999G990D00';
begin
  if v_local < date_trunc('month', v_local) + interval '14 days 8 hours' then
    return false;                                     -- before the 15th, 08:00
  end if;
  v_sum := public.payout_day_summary_unchecked();
  insert into public.payout_day_reminders (month, summary) values (v_month, v_sum) on conflict (month) do nothing;
  get diagnostics v_new = row_count;
  if v_new = 0 then
    return false;
  end if;
  if (v_sum ->> 'approved_n')::int + (v_sum ->> 'pending_n')::int + (v_sum ->> 'collaborators_n')::int > 0 then
    for a in select r.user_id from public.admin_roles r where r.role = 'finance_admin' loop
      perform public.notify(a.user_id, 'admin_message', 'Jou peman',
        'Pou peye: ' || (v_sum ->> 'approved_n') || ' retrè apwouve ($' || to_char((v_sum ->> 'approved_micro')::bigint / 1000000.0, fmt) || ')'
          || ', ' || (v_sum ->> 'collaborators_n') || ' kolaboratè ($' || to_char((v_sum ->> 'collaborators_micro')::bigint / 1000000.0, fmt) || ')'
          || '. Pou apwouve: ' || (v_sum ->> 'pending_n') || ' retrè.',
        '/admin/finans');
    end loop;
  end if;
  return true;
end;
$$;
revoke execute on function public.send_payout_day_reminder() from public, anon, authenticated;

-- Job: add the reminder (isolated so it can never block the stream work)
create or replace function public.run_stream_jobs()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  v_local timestamp := now() at time zone 'America/Port-au-Prince';
  v_today date := (now() at time zone 'America/Port-au-Prince')::date;
begin
  perform public.refresh_stream_daily(v_today - 1, v_today);
  begin
    perform public.expire_stream_reviews();
  exception when others then
    raise warning 'expire_stream_reviews failed: %', sqlerrm;
  end;
  perform public.post_stream_earnings();
  if v_local >= date_trunc('month', v_local) + interval '6 hours' then
    perform public.create_stream_close_draft(m) from public.stream_months_to_close() m;
  end if;
  begin
    perform public.send_payout_day_reminder();
  exception when others then
    raise warning 'send_payout_day_reminder failed: %', sqlerrm;
  end;
  delete from public.tracking_hits where bucket < now() - interval '2 hours';
end;
$$;
revoke execute on function public.run_stream_jobs() from public, anon, authenticated;
