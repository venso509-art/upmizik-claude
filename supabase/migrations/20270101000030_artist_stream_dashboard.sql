-- =====================================================================
-- PAYOUTS PHASE 3: artist dashboard data
--  my_stream_dashboard(days) returns, for the logged-in artist only:
--   * balance (from the ledger), USD 20 minimum, first-withdrawal date, pause switch;
--   * this month's stream earnings, LIVE: what the ledger already holds plus an
--     estimate of the valid streams the 15-minute job has not posted yet;
--   * totals and a daily series over the last N days;
--   * per track (owned or featured): plays, valid streams, unique listeners,
--     % of plays that reached the threshold, earnings this month / all time,
--     and a daily series;
--   * monthly history: valid streams, earnings by kind, payouts with HTG rate.
--  Listener identities are never returned.
-- =====================================================================

create or replace function public.my_stream_dashboard(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_days   integer := least(greatest(coalesce(p_days, 30), 7), 92);
  v_today  date := (now() at time zone 'America/Port-au-Prince')::date;
  v_from   date;
  v_month  timestamptz := public.current_month_start();
  v_mday   date := (public.current_month_start() at time zone 'America/Port-au-Prince')::date;
  v_min_ms integer;
  v_out    jsonb;
begin
  if v_uid is null then
    raise exception 'Login required' using errcode = '42501';
  end if;
  v_from := v_today - (v_days - 1);
  select stream_min_seconds * 1000 into v_min_ms from public.payout_settings where id;

  with my_songs as (
    -- songs I own, and songs where I am a featured artist (with my share of the money)
    select s.id, s.title, s.cover_path, s.created_at, true as owner,
           greatest(100 - coalesce((select sum(sp.percentage) from public.song_splits sp where sp.song_id = s.id), 0)
                        - coalesce((select sum(sa.split_percentage) from public.song_artists sa
                                    where sa.song_id = s.id and sa.artist_id <> s.artist_id), 0), 0) as my_pct
    from public.songs s where s.artist_id = v_uid and s.archived_at is null
    union all
    select s.id, s.title, s.cover_path, s.created_at, false, sa.split_percentage
    from public.song_artists sa join public.songs s on s.id = sa.song_id
    where sa.artist_id = v_uid and s.artist_id <> v_uid and s.archived_at is null
  ), plays as (
    select p.song_id,
           count(*) as plays,
           count(*) filter (where p.listened_ms >= coalesce(v_min_ms, 30000)) as reached,
           count(distinct coalesce(p.user_id, p.visitor_id)) as listeners
    from public.song_plays p
    where p.song_id in (select id from my_songs)
      and p.started_at >= (v_from::timestamp at time zone 'America/Port-au-Prince')
    group by p.song_id
  ), vs as (
    select v.song_id,
           count(*) filter (where v.status = 'valid' and v.day >= v_from) as valid,
           count(*) filter (where v.status = 'under_review') as review,
           count(*) filter (where v.status = 'valid') as valid_all
    from public.valid_streams v
    where v.song_id in (select id from my_songs)
    group by v.song_id
  ), led as (
    select le.song_id,
           coalesce(sum(le.amount_micro) filter (where le.effective_at >= v_month), 0) as month_micro,
           coalesce(sum(le.amount_micro), 0) as all_micro
    from public.ledger_entries le join public.ledger_groups g on g.id = le.group_id
    where le.account = 'artist' and le.artist_id = v_uid and le.song_id is not null
      and g.kind in ('stream_earning', 'pool_adjustment')
    group by le.song_id
  ), unposted as (
    -- valid streams of this month the job has not posted yet: my estimated share
    select v.song_id, floor(sum(v.rate_micro) * ms.my_pct / 100)::bigint as micro
    from public.valid_streams v join my_songs ms on ms.id = v.song_id
    where v.status = 'valid' and v.ledger_group_id is null and v.day >= v_mday
    group by v.song_id, ms.my_pct
  ), daily as (
    select d.song_id, d.day, sum(d.valid_streams) as valid, sum(d.plays) as plays
    from public.stream_daily d
    where d.song_id in (select id from my_songs) and d.day >= v_from
    group by d.song_id, d.day
  ), today_live as (
    -- today's valid streams straight from the source (stream_daily lags up to 15 min)
    select v.song_id, count(*) as valid from public.valid_streams v
    where v.song_id in (select id from my_songs) and v.day = v_today and v.status = 'valid'
    group by v.song_id
  )
  select jsonb_build_object(
    'days', v_days,
    'balance', (select to_jsonb(b) from public.artist_balance_usd(v_uid) b),
    'settings', (select jsonb_build_object(
        'min_withdrawal_micro', s.min_withdrawal_micro,
        'payouts_paused', s.payouts_paused,
        'rate_micro', public.stream_rate_at(now()),
        'min_seconds', s.stream_min_seconds,
        'per_day', s.streams_per_listener_day)
      from public.payout_settings s where s.id),
    'eligible_from', (select pr.approved_at + make_interval(months => public.payout_wait_months())
                      from public.profiles pr where pr.id = v_uid),
    'month_streams_micro', coalesce((select sum(month_micro) from led), 0) + coalesce((select sum(micro) from unposted), 0),
    'month_valid', coalesce((select count(*) from public.valid_streams v
                             where v.song_id in (select id from my_songs) and v.status = 'valid' and v.day >= v_mday), 0),
    'totals', jsonb_build_object(
      'plays', coalesce((select sum(plays) from plays), 0),
      'reached', coalesce((select sum(reached) from plays), 0),
      'valid', coalesce((select sum(valid) from vs), 0),
      'under_review', coalesce((select sum(review) from vs), 0),
      'listeners', coalesce((
        select count(distinct coalesce(p.user_id, p.visitor_id)) from public.song_plays p
        where p.song_id in (select id from my_songs)
          and p.started_at >= (v_from::timestamp at time zone 'America/Port-au-Prince')), 0)),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', g.day::date,
               'valid', case when g.day::date = v_today
                             then coalesce((select sum(valid) from today_live), 0)
                             else coalesce((select sum(valid) from daily d where d.day = g.day::date), 0) end,
               'plays', coalesce((select sum(plays) from daily d where d.day = g.day::date), 0))
             order by g.day)
      from generate_series(v_from::timestamp, v_today::timestamp, interval '1 day') g(day)), '[]'::jsonb),
    'tracks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'song_id', ms.id, 'title', ms.title, 'cover_path', ms.cover_path, 'owner', ms.owner, 'my_pct', ms.my_pct,
               'plays', coalesce(pl.plays, 0), 'reached', coalesce(pl.reached, 0), 'listeners', coalesce(pl.listeners, 0),
               'valid', coalesce(vs.valid, 0), 'valid_all', coalesce(vs.valid_all, 0), 'under_review', coalesce(vs.review, 0),
               'month_micro', coalesce(led.month_micro, 0) + coalesce(up.micro, 0),
               'all_micro', coalesce(led.all_micro, 0) + coalesce(up.micro, 0),
               'daily', (select jsonb_agg(
                           case when g.day::date = v_today then coalesce((select t.valid from today_live t where t.song_id = ms.id), 0)
                                else coalesce((select d.valid from daily d where d.song_id = ms.id and d.day = g.day::date), 0) end
                           order by g.day)
                         from generate_series(v_from::timestamp, v_today::timestamp, interval '1 day') g(day)))
             order by coalesce(vs.valid, 0) desc, coalesce(pl.plays, 0) desc, ms.created_at desc)
      from my_songs ms
      left join plays pl on pl.song_id = ms.id
      left join vs on vs.song_id = ms.id
      left join led on led.song_id = ms.id
      left join unposted up on up.song_id = ms.id), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(h order by h.month desc)
      from (
        select m.month,
               (select count(*) from public.valid_streams v
                where v.song_id in (select id from my_songs) and v.status = 'valid'
                  and date_trunc('month', v.day::timestamp)::date = m.month) as valid,
               coalesce(sum(le.amount_micro) filter (where g.kind in ('stream_earning', 'pool_adjustment')), 0) as streams_micro,
               coalesce(sum(le.amount_micro) filter (where g.kind in ('tip', 'gift', 'sale')
                                                     or (g.kind = 'adjustment' and g.memo ? 'reverses')), 0) as other_micro,
               coalesce(sum(le.amount_micro) filter (where g.kind = 'opening_balance'), 0) as opening_micro,
               coalesce(jsonb_agg(jsonb_build_object(
                          'at', g.effective_at, 'micro', -le.amount_micro,
                          'htg', g.memo -> 'htg', 'htg_per_usd', g.memo -> 'htg_per_usd', 'method', g.memo -> 'method'))
                        filter (where g.kind = 'payout' and not exists (
                                  -- a payout set back from paid is reversed: do not list it
                                  select 1 from public.ledger_groups r
                                  where r.kind = 'withdrawal_release' and r.memo ->> 'reverses' = g.id::text)),
                        '[]'::jsonb) as payouts
        from (
          select distinct date_trunc('month', le2.effective_at at time zone 'America/Port-au-Prince')::date as month
          from public.ledger_entries le2 where le2.account = 'artist' and le2.artist_id = v_uid
        ) m
        join public.ledger_entries le
          on le.account = 'artist' and le.artist_id = v_uid
         and date_trunc('month', le.effective_at at time zone 'America/Port-au-Prince')::date = m.month
        join public.ledger_groups g on g.id = le.group_id
        group by m.month
        order by m.month desc
        limit 12
      ) h), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;
revoke execute on function public.my_stream_dashboard(integer) from public, anon;
grant execute on function public.my_stream_dashboard(integer) to authenticated;
