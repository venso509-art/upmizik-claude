-- =====================================================================
-- PAYOUTS PHASE 5a: finance settings + review of flagged streams
--  * admin_update_payout_settings(jsonb): finance admin only. Edits the stream
--    rate (a new stream_rates row from now on: never retroactive), the listening
--    threshold, streams per listener per day, the USD minimum withdrawal, the
--    monthly stream budget and the global "pause payouts" switch. Every change is
--    written to audit_log with the values before and after.
--  * admin_review_streams(ids, action, note): finance admin only. Approves
--    (-> valid, posted to the ledger like any stream, at its original rate and
--    date) or rejects (-> rejected, never paid) streams under review, in bulk.
--  * run_stream_jobs also rejects streams still under review after 30 days
--    (owner's decision), once a day is enough but it is cheap to check each run.
--  * admin_finance_audit(limit): money-related audit entries for the admin pages.
-- =====================================================================

-- Refresh stream_daily for any set of days (refresh_stream_daily accepts at most 62 days)
create or replace function public.refresh_stream_days(p_days date[])
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  d date;
begin
  for d in select distinct x from unnest(p_days) x where x is not null order by 1 loop
    perform public.refresh_stream_daily(d, d);
  end loop;
end;
$$;
revoke execute on function public.refresh_stream_days(date[]) from public, anon, authenticated;

create or replace function public.admin_update_payout_settings(p_changes jsonb)
returns jsonb
language plpgsql
security definer set search_path = ''
as $$
declare
  s        public.payout_settings;
  v_before jsonb;
  v_after  jsonb;
  v_rate   bigint := public.stream_rate_at(now());
  v_new_rate bigint;
  k        text;
begin
  if not public.is_finance_admin() then
    raise exception 'Finance admins only' using errcode = '42501';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'object' then
    raise exception 'Nothing to change';
  end if;
  for k in select jsonb_object_keys(p_changes) loop
    if k not in ('rate_micro', 'stream_min_seconds', 'streams_per_listener_day', 'min_withdrawal_micro',
                 'monthly_stream_budget_micro', 'payouts_paused') then
      raise exception 'Unknown setting: %', k;
    end if;
  end loop;

  select * into s from public.payout_settings where id for update;
  v_before := jsonb_build_object(
    'rate_micro', v_rate, 'stream_min_seconds', s.stream_min_seconds, 'streams_per_listener_day', s.streams_per_listener_day,
    'min_withdrawal_micro', s.min_withdrawal_micro, 'monthly_stream_budget_micro', s.monthly_stream_budget_micro,
    'payouts_paused', s.payouts_paused);

  -- The table checks enforce the allowed ranges (an invalid value raises and nothing changes)
  update public.payout_settings set
    stream_min_seconds          = coalesce((p_changes ->> 'stream_min_seconds')::integer, stream_min_seconds),
    streams_per_listener_day    = coalesce((p_changes ->> 'streams_per_listener_day')::integer, streams_per_listener_day),
    min_withdrawal_micro        = coalesce((p_changes ->> 'min_withdrawal_micro')::bigint, min_withdrawal_micro),
    monthly_stream_budget_micro = coalesce((p_changes ->> 'monthly_stream_budget_micro')::bigint, monthly_stream_budget_micro),
    payouts_paused              = coalesce((p_changes ->> 'payouts_paused')::boolean, payouts_paused),
    updated_at = now(),
    updated_by = auth.uid()
  where id;

  v_new_rate := (p_changes ->> 'rate_micro')::bigint;
  if v_new_rate is not null and v_new_rate is distinct from v_rate then
    if v_new_rate <= 0 or v_new_rate > 100000 then            -- at most USD 100 per 1000 streams
      raise exception 'Invalid rate';
    end if;
    insert into public.stream_rates (rate_micro, effective_from, created_by) values (v_new_rate, now(), auth.uid());
  end if;

  select jsonb_build_object(
    'rate_micro', public.stream_rate_at(now()), 'stream_min_seconds', stream_min_seconds,
    'streams_per_listener_day', streams_per_listener_day, 'min_withdrawal_micro', min_withdrawal_micro,
    'monthly_stream_budget_micro', monthly_stream_budget_micro, 'payouts_paused', payouts_paused)
  into v_after from public.payout_settings where id;

  if v_after is distinct from v_before then
    insert into public.audit_log (actor_id, action, entity, entity_id, details)
    values (auth.uid(), 'payout_settings.updated', 'payout_settings', null,
            jsonb_build_object('before', v_before, 'after', v_after));
  end if;
  return v_after;
end;
$$;
revoke execute on function public.admin_update_payout_settings(jsonb) from public, anon;
grant execute on function public.admin_update_payout_settings(jsonb) to authenticated;

-- Approve or reject streams under review, in bulk
create or replace function public.admin_review_streams(p_ids uuid[], p_action text, p_note text default null)
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  v_n    integer;
  v_days date[];
begin
  if not public.is_finance_admin() then
    raise exception 'Finance admins only' using errcode = '42501';
  end if;
  if p_action not in ('approve', 'reject') then
    raise exception 'Unknown action';
  end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 500 then
    raise exception 'Select between 1 and 500 streams';
  end if;

  -- Approving gives the status the stream would have had without flags: 'valid' only if
  -- the artist's plan covered the moment of the stream, otherwise 'unpaid_plan'.
  with u as (
    update public.valid_streams v set
      status = case
        when p_action = 'reject' then 'rejected'
        when exists (select 1 from public.profiles pr
                     where pr.id = v.artist_id and pr.role = 'artist' and pr.status = 'approved'
                       and coalesce(pr.plan_until > v.validated_at, false)) then 'valid'
        else 'unpaid_plan'
      end,
      reviewed_by = auth.uid(),
      reviewed_at = now()
    where v.id = any (p_ids) and v.status = 'under_review'     -- only streams still waiting
    returning v.day
  )
  select count(*), array_agg(day) into v_n, v_days from u;

  if v_n > 0 then
    insert into public.audit_log (actor_id, action, entity, entity_id, details)
    values (auth.uid(), case when p_action = 'approve' then 'streams.approved' else 'streams.rejected' end, 'valid_streams', null,
            jsonb_build_object('count', v_n, 'ids', to_jsonb(p_ids), 'note', nullif(trim(coalesce(p_note, '')), '')));
    perform public.refresh_stream_days(v_days);
    if p_action = 'approve' then
      perform public.post_stream_earnings();
    end if;
  end if;
  return v_n;
end;
$$;
revoke execute on function public.admin_review_streams(uuid[], text, text) from public, anon;
grant execute on function public.admin_review_streams(uuid[], text, text) to authenticated;

-- Streams still under review after 30 days are rejected (they never become money)
create or replace function public.expire_stream_reviews()
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  v_n    integer;
  v_days date[];
begin
  with u as (
    update public.valid_streams set
      status = 'rejected',
      flags = array_append(flags, 'review_expired'),
      reviewed_at = now()
    where status = 'under_review' and validated_at < now() - interval '30 days'
    returning day
  )
  select count(*), array_agg(day) into v_n, v_days from u;
  if v_n > 0 then
    insert into public.audit_log (actor_id, action, entity, entity_id, details)
    values (null, 'streams.review_expired', 'valid_streams', null, jsonb_build_object('count', v_n, 'days', 30));
    perform public.refresh_stream_days(v_days);
  end if;
  return v_n;
end;
$$;
revoke execute on function public.expire_stream_reviews() from public, anon, authenticated;

-- Money-related audit entries (settings, reviews, closes, withdrawals)
create or replace function public.admin_finance_audit(p_limit integer default 50)
returns table (id uuid, created_at timestamptz, actor_name text, action text, details jsonb)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return query
    select a.id, a.created_at, p.display_name, a.action, a.details
    from public.audit_log a
    left join public.profiles p on p.id = a.actor_id
    where a.action like 'payout_settings.%' or a.action like 'streams.%'
       or a.action like 'stream_close.%' or a.action like 'withdrawal.%'
    order by a.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;
revoke execute on function public.admin_finance_audit(integer) from public, anon;
grant execute on function public.admin_finance_audit(integer) to authenticated;

-- Job: add the review expiry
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
    raise warning 'expire_stream_reviews failed: %', sqlerrm;   -- never block posting and closes
  end;
  perform public.post_stream_earnings();
  if v_local >= date_trunc('month', v_local) + interval '6 hours' then
    perform public.create_stream_close_draft(m) from public.stream_months_to_close() m;
  end if;
  delete from public.tracking_hits where bucket < now() - interval '2 hours';
end;
$$;
revoke execute on function public.run_stream_jobs() from public, anon, authenticated;

-- Review list: oldest first, so nothing reaches the 30-day expiry unseen
create or replace function public.admin_streams_under_review(p_limit integer default 100)
returns table (
  id uuid, validated_at timestamptz, song_id uuid, song_title text,
  artist_name text, listener_name text, flags text[], rate_micro bigint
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
    select v.id, v.validated_at, v.song_id, s.title, a.display_name, l.display_name, v.flags, v.rate_micro
    from public.valid_streams v
    join public.songs s on s.id = v.song_id
    join public.profiles a on a.id = v.artist_id
    join public.profiles l on l.id = v.listener_id
    where v.status = 'under_review'
    order by v.validated_at asc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;
revoke execute on function public.admin_streams_under_review(integer) from public, anon;
grant execute on function public.admin_streams_under_review(integer) to authenticated;

-- ---------- Pause switch, enforced in the database ----------
-- While payouts_paused is on: no new withdrawal request and no withdrawal marked paid.
-- (Rejecting a withdrawal stays possible: it gives the money back to the artist.)
create or replace function public.payouts_pause_guard()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if coalesce((select payouts_paused from public.payout_settings where id), false)
     and (tg_op = 'INSERT' or (new.status = 'paid' and old.status is distinct from 'paid')) then
    raise exception 'Payouts are paused' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
drop trigger if exists payouts_pause_guard on public.payouts;
create trigger payouts_pause_guard before insert or update of status on public.payouts
  for each row execute function public.payouts_pause_guard();
