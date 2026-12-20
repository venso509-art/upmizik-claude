-- =====================================================================
-- PAYOUTS PHASE 5b: USD withdrawals (replace the old HTG withdrawal requests)
--  States: pending -> approved -> paid | failed, or pending/approved -> rejected.
--  Ledger:
--   * request  : 'withdrawal_hold'  artist -X / cash_out +X  (money leaves "available")
--   * rejected / failed : the hold is reversed (kind 'withdrawal_hold', memo.reverses)
--   * paid     : the hold is reversed AND a 'payout' group artist -X / cash_out +X is
--                posted, with the HTG rate and amount the finance admin entered.
--  Rules kept from the old flow (owner's decision): withdrawal PIN (5 tries, then
--  30 min lock), first withdrawal 3 months after approval, USD minimum from
--  payout_settings (20). At most one open withdrawal per artist. The pause switch
--  blocks requests and payments.
--  The old request_payout (HTG) is closed: pending HTG withdrawals still go through
--  the old admin page until they are done.
-- =====================================================================

create table if not exists public.withdrawals (
  id            uuid primary key default gen_random_uuid(),
  artist_id     uuid references public.profiles (id) on delete set null,
  amount_micro  bigint not null check (amount_micro > 0),
  method        public.donation_method not null,
  phone         text not null check (char_length(phone) between 8 and 20),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'paid', 'rejected', 'failed')),
  htg_per_usd   numeric(10, 4) check (htg_per_usd > 0),
  amount_htg    numeric(14, 2) check (amount_htg > 0),
  reference     text check (char_length(reference) <= 100),
  admin_note    text check (char_length(admin_note) <= 500),
  hold_group_id uuid references public.ledger_groups (id),
  requested_at  timestamptz not null default now(),
  approved_at   timestamptz,
  approved_by   uuid,
  closed_at     timestamptz,                 -- paid, rejected or failed
  closed_by     uuid,
  check (status <> 'paid' or (reference is not null and htg_per_usd is not null and amount_htg is not null)),
  check (status not in ('rejected', 'failed') or admin_note is not null)
);
create index if not exists withdrawals_artist_idx on public.withdrawals (artist_id, requested_at desc);
create index if not exists withdrawals_open_idx on public.withdrawals (status) where status in ('pending', 'approved');
-- one open withdrawal per artist
create unique index if not exists withdrawals_one_open_idx on public.withdrawals (artist_id) where status in ('pending', 'approved');

alter table public.withdrawals enable row level security;
drop policy if exists "Artists read their withdrawals" on public.withdrawals;
create policy "Artists read their withdrawals" on public.withdrawals
  for select to authenticated using (artist_id = auth.uid() or public.is_finance_admin());
-- No insert/update/delete policies: only through the functions below.

-- Pause switch also guards this table
drop trigger if exists withdrawals_pause_guard on public.withdrawals;
create trigger withdrawals_pause_guard before insert or update of status on public.withdrawals
  for each row execute function public.payouts_pause_guard();

-- ---------- Artist: request ----------
create or replace function public.request_withdrawal(p_amount_micro bigint, p_method public.donation_method, p_phone text, p_pin text)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_priv  public.artist_private%rowtype;
  v_min   bigint;
  v_pause boolean;
  v_from  timestamptz;
  v_avail bigint;
  v_id    uuid;
  v_group uuid;
  v_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g');
  a       record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Ou dwe konekte');
  end if;
  if not exists (select 1 from public.profiles where id = v_uid and role = 'artist' and status = 'approved') then
    return jsonb_build_object('ok', false, 'error', 'Se sèlman atis apwouve ki ka mande yon retrè');
  end if;
  select min_withdrawal_micro, payouts_paused into v_min, v_pause from public.payout_settings where id;
  if v_pause then
    return jsonb_build_object('ok', false, 'error', 'Retrè yo sispann pou kounye a. Eseye ankò pita.');
  end if;

  -- PIN (same rules as the old flow)
  select * into v_priv from public.artist_private where user_id = v_uid for update;
  if v_priv.pin_hash is null then
    return jsonb_build_object('ok', false, 'error', 'Ou dwe kreye yon PIN retrè anvan (paj Revni & Finans)');
  end if;
  if v_priv.pin_locked_until is not null and v_priv.pin_locked_until > now() then
    return jsonb_build_object('ok', false, 'error',
      'Twòp move PIN. Eseye ankò apre ' || to_char(v_priv.pin_locked_until at time zone 'America/Port-au-Prince', 'HH24:MI'));
  end if;
  if p_pin is null or extensions.crypt(p_pin, v_priv.pin_hash) <> v_priv.pin_hash then
    update public.artist_private
    set pin_failed_attempts = pin_failed_attempts + 1,
        pin_locked_until = case when pin_failed_attempts + 1 >= 5 then now() + interval '30 minutes' end
    where user_id = v_uid;
    return jsonb_build_object('ok', false, 'error',
      case when v_priv.pin_failed_attempts + 1 >= 5
        then 'PIN nan pa kòrèk. Retrè yo bloke pou 30 minit.'
        else 'PIN nan pa kòrèk (' || (5 - v_priv.pin_failed_attempts - 1) || ' tantativ ki rete)' end);
  end if;
  update public.artist_private set pin_failed_attempts = 0, pin_locked_until = null where user_id = v_uid;

  if char_length(regexp_replace(v_phone, '\D', '', 'g')) < 8 or char_length(v_phone) > 20 then
    return jsonb_build_object('ok', false, 'error', 'Nimewo telefòn nan pa valid');
  end if;
  if p_amount_micro is null or p_amount_micro < v_min then
    return jsonb_build_object('ok', false, 'error',
      'Montan minimòm pou yon retrè se $' || to_char(v_min / 1000000.0, 'FM999G990D00'));
  end if;

  perform pg_advisory_xact_lock(hashtext('withdraw:' || v_uid::text));
  select pr.approved_at + make_interval(months => public.payout_wait_months()) into v_from from public.profiles pr where pr.id = v_uid;
  if v_from is null or v_from > now() then
    return jsonb_build_object('ok', false, 'error',
      'Ou ka mande retrè apati ' || coalesce(to_char(v_from at time zone 'America/Port-au-Prince', 'DD/MM/YYYY'), '?')
        || ' (3 mwa apre kont ou apwouve)');
  end if;
  if exists (select 1 from public.withdrawals where artist_id = v_uid and status in ('pending', 'approved')) then
    return jsonb_build_object('ok', false, 'error', 'Ou gen yon retrè k ap tann deja. Tann li fini anvan w mande yon lòt.');
  end if;
  select available_micro into v_avail from public.artist_balance_usd(v_uid);
  if p_amount_micro > coalesce(v_avail, 0) then
    return jsonb_build_object('ok', false, 'error',
      'Montan an depase balans disponib ou ($' || to_char(greatest(coalesce(v_avail, 0), 0) / 1000000.0, 'FM999G990D00') || ')');
  end if;

  insert into public.withdrawals (artist_id, amount_micro, method, phone)
  values (v_uid, p_amount_micro, p_method, v_phone)
  returning id into v_id;
  v_group := public.post_ledger_group(
    'withdrawal-hold:' || v_id, 'withdrawal_hold', now(), 'withdrawal', v_id,
    jsonb_build_array(
      jsonb_build_object('account', 'artist', 'artist_id', v_uid, 'amount_micro', -p_amount_micro),
      jsonb_build_object('account', 'cash_out', 'amount_micro', p_amount_micro)),
    jsonb_build_object('method', p_method));
  update public.withdrawals set hold_group_id = v_group where id = v_id;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (v_uid, 'withdrawal.requested', 'withdrawals', v_id, jsonb_build_object('amount_micro', p_amount_micro, 'method', p_method));
  for a in select r.user_id from public.admin_roles r where r.role = 'finance_admin' loop
    perform public.notify(a.user_id, 'admin_message', 'Nouvo demann retrè',
      'Yon atis mande yon retrè $' || to_char(p_amount_micro / 1000000.0, 'FM999G990D00') || '.', '/admin/finans');
  end loop;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;
revoke execute on function public.request_withdrawal(bigint, public.donation_method, text, text) from public, anon;
grant execute on function public.request_withdrawal(bigint, public.donation_method, text, text) to authenticated;

-- ---------- Finance admin: approve / reject / pay / fail ----------
create or replace function public.admin_withdrawal_action(
  p_id uuid, p_action text, p_note text default null, p_htg_per_usd numeric default null, p_reference text default null
)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  w      public.withdrawals;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_ref  text := nullif(trim(coalesce(p_reference, '')), '');
  v_htg  numeric;
  v_usd  text;
begin
  if not public.is_finance_admin() then
    raise exception 'Finance admins only' using errcode = '42501';
  end if;
  select * into w from public.withdrawals where id = p_id for update;
  if not found then
    raise exception 'Withdrawal not found';
  end if;
  v_usd := '$' || to_char(w.amount_micro / 1000000.0, 'FM999G990D00');

  if p_action = 'approve' then
    if w.status <> 'pending' then raise exception 'Only a pending withdrawal can be approved'; end if;
    update public.withdrawals set status = 'approved', approved_at = now(), approved_by = auth.uid() where id = p_id;

  elsif p_action in ('reject', 'fail') then
    if p_action = 'reject' and w.status not in ('pending', 'approved') then raise exception 'This withdrawal cannot be rejected'; end if;
    if p_action = 'fail' and w.status <> 'approved' then raise exception 'Only an approved withdrawal can fail'; end if;
    if v_note is null then raise exception 'A reason is required'; end if;
    update public.withdrawals set status = case when p_action = 'reject' then 'rejected' else 'failed' end,
      admin_note = v_note, closed_at = now(), closed_by = auth.uid() where id = p_id;
    perform public.reverse_ledger_group('withdrawal-hold:' || p_id, 'withdrawal-hold-rev:' || p_id, 'withdrawal_hold',
      jsonb_build_object('reason', p_action));
    if w.artist_id is not null and exists (select 1 from public.profiles where id = w.artist_id) then
      perform public.notify(w.artist_id, 'payout',
        case when p_action = 'reject' then 'Retrè ou a rejte' else 'Retrè ou a pa pase' end,
        'Retrè ' || v_usd || ' la: ' || v_note || '. Lajan an retounen sou balans ou.', '/dashboard/streams');
    end if;

  elsif p_action = 'pay' then
    if w.status <> 'approved' then raise exception 'Approve the withdrawal before paying it'; end if;
    if w.artist_id is null then
      raise exception 'The artist account was deleted: reject this withdrawal instead';
    end if;
    if p_htg_per_usd is null or p_htg_per_usd < 50 or p_htg_per_usd > 500 then raise exception 'Invalid HTG rate'; end if;
    if v_ref is null then raise exception 'A transaction reference is required'; end if;
    v_htg := round(w.amount_micro * p_htg_per_usd / 1000000, 2);
    update public.withdrawals set status = 'paid', htg_per_usd = p_htg_per_usd, amount_htg = v_htg, reference = v_ref,
      admin_note = coalesce(v_note, admin_note), closed_at = now(), closed_by = auth.uid() where id = p_id;
    perform public.reverse_ledger_group('withdrawal-hold:' || p_id, 'withdrawal-hold-rev:' || p_id, 'withdrawal_hold',
      jsonb_build_object('reason', 'paid'));
    perform public.post_ledger_group(
      'withdrawal-paid:' || p_id, 'payout', now(), 'withdrawal', p_id,
      jsonb_build_array(
        jsonb_build_object('account', 'artist', 'artist_id', w.artist_id, 'amount_micro', -w.amount_micro),
        jsonb_build_object('account', 'cash_out', 'amount_micro', w.amount_micro)),
      jsonb_build_object('htg', v_htg, 'htg_per_usd', p_htg_per_usd, 'method', w.method, 'reference', v_ref));
    if w.artist_id is not null and exists (select 1 from public.profiles where id = w.artist_id) then
      perform public.notify(w.artist_id, 'payout', 'Retrè ou a peye',
        'Nou voye ' || to_char(v_htg, 'FM999G999G990D00') || ' HTG (' || v_usd || ' a ' || p_htg_per_usd || ' HTG pou 1 USD) sou '
          || case when w.method = 'moncash' then 'MonCash' else 'NatCash' end || '. Referans: ' || v_ref || '.',
        '/dashboard/streams');
    end if;
  else
    raise exception 'Unknown action';
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'withdrawal.' || case p_action when 'approve' then 'approved' when 'reject' then 'rejected'
                                                     when 'fail' then 'failed' else 'paid' end,
          'withdrawals', p_id,
          jsonb_strip_nulls(jsonb_build_object('amount_micro', w.amount_micro, 'note', v_note, 'reference', v_ref,
                                               'htg_per_usd', p_htg_per_usd, 'amount_htg', v_htg)));
  return (select to_jsonb(x) from public.withdrawals x where x.id = p_id);
end;
$$;
revoke execute on function public.admin_withdrawal_action(uuid, text, text, numeric, text) from public, anon;
grant execute on function public.admin_withdrawal_action(uuid, text, text, numeric, text) to authenticated;

-- Admin list (open first, then the latest closed ones)
create or replace function public.admin_withdrawals(p_limit integer default 100)
returns table (
  id uuid, artist_id uuid, artist_name text, amount_micro bigint, method public.donation_method, phone text,
  status text, htg_per_usd numeric, amount_htg numeric, reference text, admin_note text,
  requested_at timestamptz, approved_at timestamptz, closed_at timestamptz, available_micro bigint
)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return query
    -- phone numbers and balances only for the finance admin
    select w.id, w.artist_id, p.display_name, w.amount_micro, w.method,
           case when public.is_finance_admin() then w.phone else '•••' || right(w.phone, 2) end,
           w.status, w.htg_per_usd, w.amount_htg,
           w.reference, w.admin_note, w.requested_at, w.approved_at, w.closed_at,
           case when public.is_finance_admin() and w.artist_id is not null
                then (select b.available_micro from public.artist_balance_usd_unchecked(w.artist_id) b) end
    from public.withdrawals w
    left join public.profiles p on p.id = w.artist_id
    order by (w.status in ('pending', 'approved')) desc, w.requested_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

-- ---------- Balance: count open USD withdrawals as pending ----------
-- The core math moves to an internal function (no permission check) so admin
-- lists can use it; the public one keeps its check (self or admin).
create or replace function public.artist_balance_usd_unchecked(p_artist_id uuid)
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
    -- old HTG requests still pending (not in the ledger yet: subtracted here)
    select coalesce(sum(public.htg_to_micro(p.amount_htg, public.ledger_bridge_rate())), 0)::bigint as micro
    from public.payouts p where p.artist_id = p_artist_id and p.status = 'pending'
  ), t as (
    select
      coalesce(sum(amount_micro) filter (where kind not in ('payout', 'withdrawal_hold', 'withdrawal_release')), 0)::bigint as lifetime,
      greatest(coalesce(sum(amount_micro) filter (where is_earning and effective_at >= (select start from m)), 0), 0)::bigint as month_credits,
      coalesce(sum(amount_micro) filter (where kind = 'stream_earning' and effective_at >= (select start from m)), 0)::bigint as streams_month,
      coalesce(sum(amount_micro) filter (where kind = 'stream_earning' and effective_at < (select start from m) and not closed), 0)::bigint as streams_closed_unconfirmed,
      -- open USD withdrawals: their holds (already out of the total)
      coalesce(-sum(amount_micro) filter (where kind = 'withdrawal_hold'), 0)::bigint as held_withdrawals,
      coalesce(-sum(amount_micro) filter (where kind = 'payout'), 0)::bigint
        - coalesce(sum(amount_micro) filter (where kind = 'withdrawal_release'), 0)::bigint as paid_out,
      coalesce(sum(amount_micro), 0)::bigint as total
    from e
  )
  select t.lifetime,
         t.month_credits,
         t.streams_month,
         t.streams_month + t.streams_closed_unconfirmed,
         pend.micro + t.held_withdrawals,
         t.paid_out,
         t.total - t.month_credits - t.streams_closed_unconfirmed - pend.micro
  from t, pend;
$$;
revoke execute on function public.artist_balance_usd_unchecked(uuid) from public, anon, authenticated;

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
  select * from public.artist_balance_usd_unchecked(p_artist_id) where public.can_see_stats(p_artist_id);
$$;

revoke execute on function public.admin_withdrawals(integer) from public, anon;
grant execute on function public.admin_withdrawals(integer) to authenticated;

-- ---------- Close the old HTG request flow ----------
create or replace function public.request_payout(p_method public.donation_method, p_phone text, p_amount_htg numeric, p_pin text)
returns jsonb
language sql
security definer set search_path = ''
as $$
  select jsonb_build_object('ok', false, 'error',
    'Retrè yo fèt an USD kounye a, sou paj "Streams ak lajan" an.');
$$;
