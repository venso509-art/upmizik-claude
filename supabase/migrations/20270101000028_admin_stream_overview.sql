-- =====================================================================
-- ADMIN: read-only view of valid streams and the money they represent
--  * admin_stream_overview(days): totals today / this month, estimated amount
--    owed (micro-USD, at each stream's own rate), budget, daily series, top artists.
--  * admin_streams_under_review(limit): the flagged streams waiting for review.
-- Read only: nothing is paid or changed here (approvals come in phase 5).
-- =====================================================================

create or replace function public.admin_stream_overview(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Port-au-Prince')::date;
  v_month date := date_trunc('month', v_today)::date;
  v_days  integer := least(greatest(coalesce(p_days, 30), 1), 92);
  v_out   jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'today', (
      select jsonb_build_object(
        'valid',        count(*) filter (where status = 'valid'),
        'under_review', count(*) filter (where status = 'under_review'),
        'unpaid_plan',  count(*) filter (where status = 'unpaid_plan'),
        'rejected',     count(*) filter (where status = 'rejected'),
        'owed_micro',   coalesce(sum(rate_micro) filter (where status = 'valid'), 0))
      from public.valid_streams where day = v_today),
    'month', (
      select jsonb_build_object(
        'valid',        count(*) filter (where status = 'valid'),
        'under_review', count(*) filter (where status = 'under_review'),
        'unpaid_plan',  count(*) filter (where status = 'unpaid_plan'),
        'rejected',     count(*) filter (where status = 'rejected'),
        'owed_micro',   coalesce(sum(rate_micro) filter (where status = 'valid'), 0),
        'review_micro', coalesce(sum(rate_micro) filter (where status = 'under_review'), 0),
        'artists',      count(distinct artist_id) filter (where status = 'valid'),
        'listeners',    count(distinct listener_id) filter (where status = 'valid'))
      from public.valid_streams where day >= v_month),
    'plays_today', (
      select jsonb_build_object('plays', coalesce(sum(plays), 0), 'plays_30s', coalesce(sum(plays_30s), 0))
      from public.stream_daily where day = v_today),
    'settings', (
      select jsonb_build_object(
        'rate_micro', public.stream_rate_at(now()),
        'budget_micro', s.monthly_stream_budget_micro,
        'per_day', s.streams_per_listener_day,
        'min_seconds', s.stream_min_seconds)
      from public.payout_settings s where s.id),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'valid', d.valid, 'review', d.review, 'owed_micro', d.owed) order by d.day)
      from (
        select g.day::date as day,
               count(v.id) filter (where v.status = 'valid') as valid,
               count(v.id) filter (where v.status = 'under_review') as review,
               coalesce(sum(v.rate_micro) filter (where v.status = 'valid'), 0) as owed
        from generate_series(v_today - (v_days - 1), v_today, interval '1 day') g(day)
        left join public.valid_streams v on v.day = g.day::date
        group by g.day
      ) d), '[]'::jsonb),
    'top_artists', coalesce((
      select jsonb_agg(t order by t.owed_micro desc)
      from (
        select v.artist_id, p.display_name as name,
               count(*) as valid, sum(v.rate_micro) as owed_micro
        from public.valid_streams v join public.profiles p on p.id = v.artist_id
        where v.day >= v_month and v.status = 'valid'
        group by v.artist_id, p.display_name
        order by sum(v.rate_micro) desc
        limit 10
      ) t), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;
revoke execute on function public.admin_stream_overview(integer) from public, anon;
grant execute on function public.admin_stream_overview(integer) to authenticated;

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
    order by v.validated_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;
revoke execute on function public.admin_streams_under_review(integer) from public, anon;
grant execute on function public.admin_streams_under_review(integer) to authenticated;
