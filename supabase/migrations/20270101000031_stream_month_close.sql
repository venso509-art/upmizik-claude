-- =====================================================================
-- PAYOUTS PHASE 4: monthly close of stream earnings
--  * admin_roles + is_finance_admin(): only a finance admin (admin + 2FA + role)
--    can confirm a close. Plain admins can read it.
--  * stream_month_closes: one row per month (unique). The 15-minute job creates a
--    DRAFT for the previous month from the 1st at 06:00 Haiti time, once there is
--    stream money to close, and notifies the finance admins.
--  * confirm_stream_close(month): posts any streams still waiting, applies the pool
--    factor min(1, budget / owed) with one balanced 'pool_adjustment' group, locks
--    the month, writes the audit log and notifies each artist. Confirming twice
--    does nothing. Nothing is ever confirmed automatically (owner's decision): until
--    a month is confirmed, its stream money stays held.
--  * Streams posted after their month was closed (late, e.g. approved after a
--    review) roll into the next close, at their original rate.
--  * artist_balance_usd: stream earnings of closed months are released only once
--    their group belongs to a confirmed close.
-- =====================================================================

-- ---------- Roles ----------
create table if not exists public.admin_roles (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       text not null check (role in ('finance_admin')),
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);
alter table public.admin_roles enable row level security;
-- No policies: granted only from the SQL Editor by the owner.

create or replace function public.is_finance_admin()
returns boolean
language sql
stable
security definer set search_path = ''
as $$
  -- Money actions always need a 2FA session, even if is_admin() would accept aal1
  select public.is_admin()
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
     and exists (select 1 from public.admin_roles r where r.user_id = auth.uid() and r.role = 'finance_admin');
$$;
revoke execute on function public.is_finance_admin() from public, anon;
grant execute on function public.is_finance_admin() to authenticated;

-- ---------- Closes ----------
create table if not exists public.stream_month_closes (
  month               date primary key check (month = date_trunc('month', month)::date),
  status              text not null default 'draft' check (status in ('draft', 'confirmed')),
  created_at          timestamptz not null default now(),
  -- final figures, set at confirmation (drafts are always computed live)
  budget_micro        bigint,
  owed_micro          bigint,
  paid_micro          bigint,
  factor              numeric(12, 10),
  streams             integer,
  adjustment_group_id uuid references public.ledger_groups (id),
  confirmed_at        timestamptz,
  confirmed_by        uuid            -- no FK: history must survive account deletion
);
alter table public.stream_month_closes enable row level security;

-- Which ledger groups each confirmed close covers (a group is closed at most once)
create table if not exists public.stream_close_groups (
  group_id uuid primary key references public.ledger_groups (id),
  month    date not null references public.stream_month_closes (month)
);
create index if not exists stream_close_groups_month_idx on public.stream_close_groups (month);
alter table public.stream_close_groups enable row level security;
-- No policies on either table: read through the functions below.

-- End of a Haiti month (exclusive)
create or replace function public.haiti_month_end(p_month date)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select ((date_trunc('month', p_month::timestamp) + interval '1 month') at time zone 'America/Port-au-Prince');
$$;

-- Haiti month of a timestamp
create or replace function public.haiti_month_of(p_ts timestamptz)
returns date
language sql
stable
set search_path = ''
as $$
  select date_trunc('month', p_ts at time zone 'America/Port-au-Prince')::date;
$$;

-- Stream groups that a close of p_month covers: the month's own unclosed groups, plus
-- late groups of earlier months that are ALREADY confirmed (they roll forward).
-- Groups of an earlier month that is not confirmed yet belong to that month's close.
create or replace function public.stream_close_candidates(p_month date)
returns setof uuid
language sql
stable
security definer set search_path = ''
as $$
  select g.id from public.ledger_groups g
  where g.kind = 'stream_earning'
    and g.effective_at < public.haiti_month_end(p_month)
    and not exists (select 1 from public.stream_close_groups c where c.group_id = g.id)
    and (public.haiti_month_of(g.effective_at) = date_trunc('month', p_month)::date
         or exists (select 1 from public.stream_month_closes m
                    where m.month = public.haiti_month_of(g.effective_at) and m.status = 'confirmed'));
$$;

-- Ended months that still have stream money of their own waiting for a close
create or replace function public.stream_months_to_close()
returns setof date
language sql
stable
security definer set search_path = ''
as $$
  select distinct public.haiti_month_of(g.effective_at)
  from public.ledger_groups g
  where g.kind = 'stream_earning'
    and g.effective_at < public.current_month_start()
    and not exists (select 1 from public.stream_close_groups c where c.group_id = g.id)
    and not exists (select 1 from public.stream_month_closes m
                    where m.month = public.haiti_month_of(g.effective_at) and m.status = 'confirmed');
$$;
revoke execute on function public.stream_months_to_close() from public, anon, authenticated;
revoke execute on function public.stream_close_candidates(date) from public, anon, authenticated;

-- Pool factor
create or replace function public.stream_pool_factor(p_owed bigint, p_budget bigint)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when coalesce(p_owed, 0) <= 0 or coalesce(p_budget, 0) <= 0 then 1::numeric
              else least(1::numeric, round(p_budget::numeric / p_owed, 10)) end;
$$;

-- The adjustment lines for a set of groups: per (account, artist, song, split),
-- new amount = floor(amount * factor). Returns only non-zero deltas (all <= 0).
create or replace function public.stream_pool_deltas(p_groups uuid[], p_factor numeric)
returns table (account text, artist_id uuid, song_id uuid, split_id text, owner_id text, delta bigint)
language sql
stable
security definer set search_path = ''
as $$
  select l.account, l.artist_id, l.song_id, l.split_id, l.owner_id,
         (floor(l.total * p_factor)::bigint - l.total) as delta
  from (
    select le.account, le.artist_id, le.song_id, le.memo ->> 'split_id' as split_id, le.memo ->> 'owner_id' as owner_id,
           sum(le.amount_micro)::bigint as total
    from public.ledger_entries le
    where le.group_id = any (p_groups) and le.account <> 'stream_pool'
    group by 1, 2, 3, 4, 5
  ) l
  where p_factor < 1 and (floor(l.total * p_factor)::bigint - l.total) <> 0;
$$;
revoke execute on function public.stream_pool_deltas(uuid[], numeric) from public, anon, authenticated;

-- Figures for one month: live for a draft (what confirming now would do),
-- stored for a confirmed close. Includes the per-artist breakdown.
create or replace function public.stream_close_figures(p_month date)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  c        record;
  v_groups uuid[];
  v_all    uuid[];
  v_budget bigint;
  v_owed   bigint;
  v_factor numeric;
  v_out    jsonb;
begin
  select * into c from public.stream_month_closes where month = p_month;
  if c.status = 'confirmed' then
    v_groups := array(select group_id from public.stream_close_groups
                      where month = p_month and group_id is distinct from c.adjustment_group_id);
    v_budget := c.budget_micro;
  else
    v_groups := array(select public.stream_close_candidates(p_month));
    select monthly_stream_budget_micro into v_budget from public.payout_settings where id;
  end if;
  select coalesce(-sum(amount_micro), 0)::bigint into v_owed
  from public.ledger_entries where group_id = any (v_groups) and account = 'stream_pool';
  v_factor := case when c.status = 'confirmed' then c.factor else public.stream_pool_factor(v_owed, v_budget) end;
  v_all := v_groups || case when c.adjustment_group_id is not null then array[c.adjustment_group_id] else '{}'::uuid[] end;

  with gross as (
    select le.artist_id, sum(le.amount_micro)::bigint as gross
    from public.ledger_entries le
    where le.group_id = any (v_groups) and le.account = 'artist'
    group by le.artist_id
  ), net as (
    -- confirmed: what was really posted; draft: what the adjustment would post
    select x.artist_id, sum(x.amount)::bigint as net from (
      select le.artist_id, le.amount_micro as amount from public.ledger_entries le
      where le.group_id = any (case when c.status = 'confirmed' then v_all else v_groups end) and le.account = 'artist'
      union all
      select d.artist_id, d.delta from public.stream_pool_deltas(v_groups, v_factor) d
      where c.status is distinct from 'confirmed' and d.account = 'artist'
    ) x group by x.artist_id
  ), streams as (
    select v.artist_id, count(*) as n from public.valid_streams v
    where v.ledger_group_id = any (v_groups) group by v.artist_id
  )
  select jsonb_build_object(
    'month', p_month,
    'status', coalesce(c.status, 'none'),
    'created_at', c.created_at,
    'confirmed_at', c.confirmed_at,
    'confirmed_by', (select p.display_name from public.profiles p where p.id = c.confirmed_by),
    'budget_micro', v_budget,
    'owed_micro', v_owed,
    'factor', v_factor,
    'streams', (select count(*) from public.valid_streams v where v.ledger_group_id = any (v_groups)),
    'groups', coalesce(array_length(v_groups, 1), 0),
    'artists_net_micro', coalesce((select sum(net) from net), 0),
    'collaborators_net_micro', coalesce((
        select sum(le.amount_micro) from public.ledger_entries le
        where le.group_id = any (case when c.status = 'confirmed' then v_all else v_groups end)
          and le.account = 'collaborators_payable'), 0)
      + case when c.status = 'confirmed' then 0 else coalesce((
        select sum(d.delta) from public.stream_pool_deltas(v_groups, v_factor) d where d.account = 'collaborators_payable'), 0) end,
    'artists', coalesce((
      select jsonb_agg(jsonb_build_object('artist_id', g.artist_id, 'name', p.display_name,
                                          'streams', coalesce(s.n, 0), 'gross_micro', g.gross, 'net_micro', coalesce(n.net, 0))
                       order by g.gross desc)
      from gross g
      left join net n on n.artist_id = g.artist_id
      left join streams s on s.artist_id = g.artist_id
      left join public.profiles p on p.id = g.artist_id), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;
revoke execute on function public.stream_close_figures(date) from public, anon, authenticated;

-- Draft: one per month, only when there is stream money to close. Idempotent.
create or replace function public.create_stream_close_draft(p_month date)
returns boolean
language plpgsql
security definer set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_new   boolean;
  a       record;
begin
  if public.haiti_month_end(v_month) > now() then
    return false;                                   -- the month is not over
  end if;
  if not exists (select 1 from public.stream_close_candidates(v_month)) then
    return false;
  end if;
  insert into public.stream_month_closes (month) values (v_month) on conflict (month) do nothing;
  get diagnostics v_new = row_count;
  if v_new then
    for a in select r.user_id from public.admin_roles r where r.role = 'finance_admin' loop
      perform public.notify(a.user_id, 'admin_message', 'Fèmen mwa streams yo',
        'Kalkil streams pou ' || to_char(v_month, 'MM/YYYY') || ' pare. Verifye l epi konfime l anvan 5 mwa a.',
        '/admin/streams');
    end loop;
  end if;
  return v_new;
end;
$$;
revoke execute on function public.create_stream_close_draft(date) from public, anon, authenticated;

-- Confirm (finance admin only)
create or replace function public.confirm_stream_close(p_month date)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  v_month  date := date_trunc('month', p_month)::date;
  v_end    timestamptz := public.haiti_month_end(date_trunc('month', p_month)::date);
  c        record;
  v_budget bigint;
  v_groups uuid[];
  v_owed   bigint;
  v_factor numeric;
  v_cut    bigint := 0;
  v_items  jsonb;
  v_adj    uuid;
  a        record;
  i        integer;
begin
  if not public.is_finance_admin() then
    raise exception 'Finance admins only' using errcode = '42501';
  end if;
  if v_end > now() then
    raise exception 'This month is not over yet';
  end if;
  -- Block the 15-minute job while we close (same lock as post_stream_earnings)
  perform pg_advisory_xact_lock(hashtextextended('upmizik-post-stream-earnings', 0));

  insert into public.stream_month_closes (month) values (v_month) on conflict (month) do nothing;
  select * into c from public.stream_month_closes where month = v_month for update;
  if c.status = 'confirmed' then
    return public.stream_close_figures(v_month) || jsonb_build_object('already_confirmed', true);
  end if;
  if exists (select 1 from public.stream_month_closes where month < v_month and status = 'draft')
     or exists (select 1 from public.stream_months_to_close() m where m < v_month) then
    raise exception 'Confirm the earlier months first';
  end if;
  select monthly_stream_budget_micro into v_budget from public.payout_settings where id;
  if coalesce(v_budget, 0) <= 0 then
    raise exception 'Set a monthly stream budget first';
  end if;

  -- Post the streams still waiting for the job (it works in chunks), and refuse to close
  -- if some of this month's valid streams could not be posted.
  for i in 1..50 loop
    exit when public.post_stream_earnings() = 0;
  end loop;
  if exists (select 1 from public.valid_streams v
             where v.status = 'valid' and v.ledger_group_id is null
               and v.day >= v_month and v.day < (v_month + interval '1 month')::date) then
    raise exception 'Some valid streams of this month could not be posted yet, try again later';
  end if;
  v_groups := array(select public.stream_close_candidates(v_month));
  select coalesce(-sum(amount_micro), 0)::bigint into v_owed
  from public.ledger_entries where group_id = any (v_groups) and account = 'stream_pool';
  v_factor := public.stream_pool_factor(v_owed, v_budget);

  if v_factor < 1 then
    select coalesce(-sum(d.delta), 0)::bigint,
           jsonb_agg(jsonb_build_object(
             'account', d.account, 'artist_id', d.artist_id, 'amount_micro', d.delta, 'song_id', d.song_id,
             'memo', jsonb_strip_nulls(jsonb_build_object('pool_factor', v_factor, 'split_id', d.split_id, 'owner_id', d.owner_id))))
    into v_cut, v_items
    from public.stream_pool_deltas(v_groups, v_factor) d;
    if v_cut > 0 then
      v_adj := public.post_ledger_group(
        'stream-close:' || v_month, 'pool_adjustment', v_end - interval '1 microsecond', 'stream_close', null,
        v_items || jsonb_build_array(jsonb_build_object('account', 'stream_pool', 'amount_micro', v_cut)),
        jsonb_build_object('month', v_month, 'factor', v_factor, 'budget_micro', v_budget, 'owed_micro', v_owed));
    end if;
  end if;

  insert into public.stream_close_groups (group_id, month)
  select g, v_month from unnest(v_groups || case when v_adj is not null then array[v_adj] else '{}'::uuid[] end) g;

  update public.stream_month_closes set
    status = 'confirmed', budget_micro = v_budget, owed_micro = v_owed, paid_micro = v_owed - v_cut,
    factor = v_factor, adjustment_group_id = v_adj,
    streams = (select count(*) from public.valid_streams v where v.ledger_group_id = any (v_groups)),
    confirmed_at = now(), confirmed_by = auth.uid()
  where month = v_month;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'stream_close.confirmed', 'stream_month_closes', null,
          jsonb_build_object('month', v_month, 'owed_micro', v_owed, 'paid_micro', v_owed - v_cut,
                             'budget_micro', v_budget, 'factor', v_factor, 'groups', coalesce(array_length(v_groups, 1), 0)));

  -- Tell each artist how much stream money this close released
  for a in
    select le.artist_id, sum(le.amount_micro)::bigint as net
    from public.ledger_entries le
    where le.group_id = any (v_groups || case when v_adj is not null then array[v_adj] else '{}'::uuid[] end)
      and le.account = 'artist'
      and exists (select 1 from public.profiles p where p.id = le.artist_id)   -- deleted accounts: no notification
    group by le.artist_id
    having sum(le.amount_micro) > 0
  loop
    perform public.notify(a.artist_id, 'payout', 'Lajan streams disponib',
      'Lajan streams ou pou ' || to_char(v_month, 'MM/YYYY') || ' disponib kounye a: $'
        || to_char(a.net / 1000000.0, 'FM999G999G990D00') || '.',
      '/dashboard/streams');
  end loop;

  return public.stream_close_figures(v_month);
end;
$$;
revoke execute on function public.confirm_stream_close(date) from public, anon;
grant execute on function public.confirm_stream_close(date) to authenticated;

-- Admin read: the last closes + the month waiting for a close, with figures
create or replace function public.admin_stream_closes(p_limit integer default 12)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_prev date := (date_trunc('month', now() at time zone 'America/Port-au-Prince') - interval '1 month')::date;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'can_confirm', public.is_finance_admin(),
    'previous_month', v_prev,
    'closes', coalesce((
      select jsonb_agg(public.stream_close_figures(c.month) order by c.month desc)
      from (select month from public.stream_month_closes order by month desc limit least(greatest(coalesce(p_limit, 12), 1), 36)) c
    ), '[]'::jsonb));
end;
$$;
revoke execute on function public.admin_stream_closes(integer) from public, anon;
grant execute on function public.admin_stream_closes(integer) to authenticated;

-- ---------- Balance: release closed-month stream money only when confirmed ----------
create or replace function public.artist_balance_usd(p_artist_id uuid)
returns table (
  lifetime_micro              bigint,
  this_month_micro            bigint,
  streams_month_micro         bigint,
  streams_pending_close_micro bigint,
  pending_withdrawal_micro    bigint,
  paid_out_micro              bigint,
  available_micro             bigint
)
language sql
stable
security definer set search_path = ''
as $$
  with e as (
    select le.amount_micro, le.effective_at, g.kind,
           (g.kind in ('opening_balance', 'tip', 'gift', 'sale', 'stream_earning', 'pool_adjustment')
            or (g.kind = 'adjustment' and g.memo ? 'reverses')) as is_earning,
           exists (select 1 from public.stream_close_groups c where c.group_id = g.id) as closed
    from public.ledger_entries le join public.ledger_groups g on g.id = le.group_id
    where le.account = 'artist' and le.artist_id = p_artist_id
  ), m as (
    select public.current_month_start() as start
  ), pend as (
    select coalesce(sum(public.htg_to_micro(p.amount_htg, public.ledger_bridge_rate())), 0)::bigint as micro
    from public.payouts p where p.artist_id = p_artist_id and p.status = 'pending'
  ), t as (
    select
      coalesce(sum(amount_micro) filter (where kind not in ('payout', 'withdrawal_hold', 'withdrawal_release')), 0)::bigint as lifetime,
      greatest(coalesce(sum(amount_micro) filter (where is_earning and effective_at >= (select start from m)), 0), 0)::bigint as month_credits,
      coalesce(sum(amount_micro) filter (where kind = 'stream_earning' and effective_at >= (select start from m)), 0)::bigint as streams_month,
      coalesce(sum(amount_micro) filter (where kind = 'stream_earning' and effective_at < (select start from m) and not closed), 0)::bigint as streams_closed_unconfirmed,
      coalesce(-sum(amount_micro) filter (where kind = 'payout'), 0)::bigint
        - coalesce(sum(amount_micro) filter (where kind = 'withdrawal_release'), 0)::bigint as paid_out,
      coalesce(sum(amount_micro), 0)::bigint as total
    from e
  )
  select t.lifetime,
         t.month_credits,
         t.streams_month,
         t.streams_month + t.streams_closed_unconfirmed,
         pend.micro,
         t.paid_out,
         t.total - t.month_credits - t.streams_closed_unconfirmed - pend.micro
  from t, pend
  where public.can_see_stats(p_artist_id);
$$;

-- ---------- Job: create the draft from the 1st at 06:00 Haiti time ----------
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
  perform public.post_stream_earnings();
  if v_local >= date_trunc('month', v_local) + interval '6 hours' then
    perform public.create_stream_close_draft(m) from public.stream_months_to_close() m;
  end if;
  delete from public.tracking_hits where bucket < now() - interval '2 hours';
end;
$$;
revoke execute on function public.run_stream_jobs() from public, anon, authenticated;
