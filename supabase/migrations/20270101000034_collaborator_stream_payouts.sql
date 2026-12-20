-- =====================================================================
-- PAYOUTS PHASE 5c: paying collaborators their share of stream money
--  Collaborators (song_splits: producer, beatmaker...) have no account. Their stream
--  share sits in 'collaborators_payable' with the split id in the memo. UpMizik pays
--  them directly (owner's decision), with the same USD minimum as artists (20).
--  * Only money of CONFIRMED months counts (stream groups in a confirmed close, plus
--    the pool adjustments of those closes).
--  * Dues are grouped per person: owner artist + name + phone + method, using the
--    latest details recorded for each split. A person with shares on several songs
--    of the same artist gets one line.
--  * admin_pay_collaborator(key, rate, reference): finance admin only. Posts one
--    'collaborator_payout' group: collaborators_payable -X per split, cash_out +X,
--    with the HTG rate and amount. Audited; the owner artist is notified.
--  Tips/gifts/sales collaborator shares keep the old flow (earnings.paid_at).
-- =====================================================================

-- Balance per split (stream money only)
create or replace function public.collaborator_stream_split_balances()
returns table (split_id text, owner_id uuid, name text, role text, phone text, method text, balance_micro bigint, last_at timestamptz)
language sql
stable
security definer set search_path = ''
as $$
  with lines as (
    select le.memo ->> 'split_id' as split_id, le.amount_micro, le.effective_at, le.memo, g.kind
    from public.ledger_entries le
    join public.ledger_groups g on g.id = le.group_id
    where le.account = 'collaborators_payable'
      and le.memo ? 'split_id'
      and (
        (g.kind in ('stream_earning', 'pool_adjustment')
          and exists (select 1 from public.stream_close_groups c
                      join public.stream_month_closes m on m.month = c.month and m.status = 'confirmed'
                      where c.group_id = g.id))
        or (g.kind = 'collaborator_payout' and g.memo ->> 'source' = 'streams')
      )
  ), info as (
    -- latest details recorded for each split (from its stream entries)
    select distinct on (l.split_id) l.split_id, l.memo
    from lines l where l.kind = 'stream_earning'
    order by l.split_id, l.effective_at desc
  )
  select l.split_id,
         (i.memo ->> 'owner_id')::uuid,
         i.memo ->> 'name', i.memo ->> 'role', i.memo ->> 'phone', i.memo ->> 'method',
         sum(l.amount_micro)::bigint,
         max(l.effective_at)
  from lines l join info i on i.split_id = l.split_id
  group by l.split_id, i.memo;
$$;
revoke execute on function public.collaborator_stream_split_balances() from public, anon, authenticated;

-- Person key: owner + name + phone digits + method
create or replace function public.collaborator_key(p_owner uuid, p_name text, p_phone text, p_method text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_owner::text, '') || '|' || lower(trim(coalesce(p_name, ''))) || '|'
      || regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') || '|' || coalesce(p_method, '');
$$;

-- Admin list: one line per person, with what is due
create or replace function public.admin_collaborator_stream_dues()
returns table (
  key text, owner_id uuid, owner_name text, name text, roles text, phone text, method text,
  due_micro bigint, splits integer, payable boolean
)
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_min bigint;
  v_fin boolean := public.is_finance_admin();
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select min_withdrawal_micro into v_min from public.payout_settings where id;
  return query
    select md5(public.collaborator_key(b.owner_id, min(b.name), min(b.phone), min(b.method))) as k,
           b.owner_id, p.display_name, min(b.name), string_agg(distinct b.role, ', '),
           case when v_fin then min(b.phone) else '•••' || right(coalesce(min(b.phone), ''), 2) end,
           min(b.method),
           sum(b.balance_micro)::bigint, count(*)::integer,
           sum(b.balance_micro) >= v_min and min(b.phone) is not null and min(b.method) is not null
    from public.collaborator_stream_split_balances() b
    left join public.profiles p on p.id = b.owner_id
    group by b.owner_id, lower(trim(b.name)), regexp_replace(coalesce(b.phone, ''), '\D', '', 'g'), coalesce(b.method, ''), p.display_name
    having sum(b.balance_micro) > 0
    order by sum(b.balance_micro) desc;
end;
$$;
revoke execute on function public.admin_collaborator_stream_dues() from public, anon;
grant execute on function public.admin_collaborator_stream_dues() to authenticated;

-- Pay one person everything due (finance admin)
create or replace function public.admin_pay_collaborator(p_key text, p_htg_per_usd numeric, p_reference text, p_expected_micro bigint)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  v_ref   text := nullif(trim(coalesce(p_reference, '')), '');
  v_min   bigint;
  v_total bigint;
  v_items jsonb;
  v_owner uuid;
  v_name  text;
  v_phone text;
  v_method text;
  v_htg   numeric;
  v_group uuid;
  v_key   text;
begin
  if not public.is_finance_admin() then
    raise exception 'Finance admins only' using errcode = '42501';
  end if;
  if coalesce((select payouts_paused from public.payout_settings where id), false) then
    raise exception 'Payouts are paused';
  end if;
  if p_htg_per_usd is null or p_htg_per_usd < 50 or p_htg_per_usd > 500 then
    raise exception 'Invalid HTG rate';
  end if;
  if v_ref is null or char_length(v_ref) > 100 then
    raise exception 'A transaction reference is required';
  end if;
  -- one payment at a time (same lock for every collaborator payment)
  perform pg_advisory_xact_lock(hashtext('collaborator-stream-payout'));
  select min_withdrawal_micro into v_min from public.payout_settings where id;

  select sum(b.balance_micro)::bigint,
         jsonb_agg(jsonb_build_object('account', 'collaborators_payable', 'amount_micro', -b.balance_micro,
                                      'memo', jsonb_build_object('split_id', b.split_id, 'owner_id', b.owner_id, 'name', b.name,
                                                                 'phone', b.phone, 'method', b.method, 'source', 'streams'))),
         min(b.owner_id::text)::uuid, min(b.name), min(b.phone), min(b.method)
  into v_total, v_items, v_owner, v_name, v_phone, v_method
  from public.collaborator_stream_split_balances() b
  -- same lines as the dues list (negative split balances included, so the total matches)
  where md5(public.collaborator_key(b.owner_id, b.name, b.phone, b.method)) = p_key and b.balance_micro <> 0;
  if v_total is null or v_total <= 0 then
    raise exception 'Nothing is due to this collaborator';
  end if;
  if v_total < v_min then
    raise exception 'Below the minimum payout';
  end if;
  -- the amount the admin saw (and sent) must still be the amount due
  if p_expected_micro is distinct from v_total then
    raise exception 'The amount due changed, reload the page';
  end if;
  if v_phone is null or v_method is null then
    raise exception 'This collaborator has no phone or method';
  end if;

  v_htg := round(v_total * p_htg_per_usd / 1000000, 2);
  v_key := 'collab-streams-paid:' || md5(p_key || ':' || v_ref);
  if exists (select 1 from public.ledger_groups where idempotency_key = v_key) then
    raise exception 'Already paid with this reference';
  end if;
  v_group := public.post_ledger_group(
    v_key, 'collaborator_payout', now(), 'collaborator', null,
    v_items || jsonb_build_array(jsonb_build_object('account', 'cash_out', 'amount_micro', v_total)),
    jsonb_build_object('source', 'streams', 'key', p_key, 'name', v_name, 'owner_id', v_owner,
                       'phone', v_phone, 'method', v_method, 'htg', v_htg, 'htg_per_usd', p_htg_per_usd, 'reference', v_ref));

  insert into public.audit_log (actor_id, action, entity, entity_id, details)
  values (auth.uid(), 'withdrawal.collaborator_paid', 'ledger_groups', v_group,
          jsonb_build_object('amount_micro', v_total, 'name', v_name, 'amount_htg', v_htg,
                             'htg_per_usd', p_htg_per_usd, 'reference', v_ref));
  if exists (select 1 from public.profiles where id = v_owner) then
    perform public.notify(v_owner, 'payout', 'Kolaboratè ou a resevwa pa l',
      'UpMizik voye ' || to_char(v_htg, 'FM999G999G990D00') || ' HTG bay ' || v_name
        || ' pou pa l nan streams chante ou yo.', '/dashboard/streams');
  end if;
  return jsonb_build_object('group_id', v_group, 'amount_micro', v_total, 'amount_htg', v_htg);
end;
$$;
revoke execute on function public.admin_pay_collaborator(text, numeric, text, bigint) from public, anon;
grant execute on function public.admin_pay_collaborator(text, numeric, text, bigint) to authenticated;

-- History of collaborator stream payouts
create or replace function public.admin_collaborator_stream_payouts(p_limit integer default 50)
returns table (group_id uuid, paid_at timestamptz, name text, owner_name text, amount_micro bigint,
               amount_htg numeric, htg_per_usd numeric, method text, reference text)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return query
    select g.id, g.effective_at, g.memo ->> 'name', p.display_name,
           (select sum(e.amount_micro) from public.ledger_entries e where e.group_id = g.id and e.account = 'cash_out')::bigint,
           (g.memo ->> 'htg')::numeric, (g.memo ->> 'htg_per_usd')::numeric, g.memo ->> 'method', g.memo ->> 'reference'
    from public.ledger_groups g
    left join public.profiles p on p.id = (g.memo ->> 'owner_id')::uuid
    where g.kind = 'collaborator_payout' and g.memo ->> 'source' = 'streams'
    order by g.effective_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 500);
end;
$$;
revoke execute on function public.admin_collaborator_stream_payouts(integer) from public, anon;
grant execute on function public.admin_collaborator_stream_payouts(integer) to authenticated;
