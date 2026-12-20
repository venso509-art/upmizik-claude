-- =====================================================================
-- PAYOUTS PHASE 2: append-only, double-entry ledger in micro-USD
--
-- * Every money movement is a GROUP of entries that sums to exactly 0
--   (checked at commit). Rows are never updated or deleted: a correction is
--   a new reversing group.
-- * Accounts:
--     artist                (artist_id set)  money owed to an artist
--     collaborators_payable                  money owed to outside collaborators
--     platform_receipts                      money UpMizik received from fans
--     stream_pool                            UpMizik's stream budget
--     cash_out                               money that left UpMizik (payouts)
--     opening                                counterpart of the one-time opening balances
-- * Feeds (the old HTG system keeps running in parallel until phase 5):
--     - opening balances: old HTG balances converted once at 145 HTG/USD;
--     - every NEW row in public.earnings (donations, gifts, sales), converted at
--       settings.htg_per_usd at that moment;
--     - old HTG withdrawals marked paid, and collaborators marked paid;
--     - valid streams, posted by the 15-minute job and split like donations.
-- * Balances are always computed from the entries; nothing stores a balance.
-- =====================================================================

-- ---------- Tables ----------
create table if not exists public.ledger_groups (
  id              uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique check (char_length(idempotency_key) between 3 and 200),
  kind            text not null check (kind in ('opening_balance', 'tip', 'gift', 'sale', 'stream_earning',
                                                'pool_adjustment', 'withdrawal_hold', 'withdrawal_release',
                                                'payout', 'collaborator_payout', 'adjustment')),
  ref_type        text,
  ref_id          uuid,
  effective_at    timestamptz not null,           -- accounting date (decides the month)
  memo            jsonb not null default '{}',
  created_by      uuid,                            -- no FK: history must survive account deletion
  created_at      timestamptz not null default now()
);
create index if not exists ledger_groups_ref_idx on public.ledger_groups (ref_type, ref_id);

create table if not exists public.ledger_entries (
  id           bigint generated always as identity primary key,
  group_id     uuid not null references public.ledger_groups (id),
  account      text not null check (account in ('artist', 'collaborators_payable', 'platform_receipts',
                                                'stream_pool', 'cash_out', 'opening')),
  artist_id    uuid,                               -- set for 'artist' (no FK, see above)
  amount_micro bigint not null check (amount_micro <> 0),  -- + credit to the account, - debit
  song_id      uuid,
  effective_at timestamptz not null,
  memo         jsonb not null default '{}',
  check ((account = 'artist') = (artist_id is not null))
);
create index if not exists ledger_entries_artist_idx on public.ledger_entries (artist_id, effective_at) where artist_id is not null;
create index if not exists ledger_entries_group_idx  on public.ledger_entries (group_id);

alter table public.ledger_groups enable row level security;
alter table public.ledger_entries enable row level security;
-- No policies: read only through the functions below.

-- ---------- Append-only ----------
create or replace function public.ledger_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'The ledger is append-only: post a reversing group instead (% on %)', tg_op, tg_table_name;
end;
$$;

drop trigger if exists ledger_groups_append_only on public.ledger_groups;
create trigger ledger_groups_append_only before update or delete on public.ledger_groups
  for each row execute function public.ledger_append_only();
drop trigger if exists ledger_entries_append_only on public.ledger_entries;
create trigger ledger_entries_append_only before update or delete on public.ledger_entries
  for each row execute function public.ledger_append_only();
drop trigger if exists ledger_groups_no_truncate on public.ledger_groups;
create trigger ledger_groups_no_truncate before truncate on public.ledger_groups
  for each statement execute function public.ledger_append_only();
drop trigger if exists ledger_entries_no_truncate on public.ledger_entries;
create trigger ledger_entries_no_truncate before truncate on public.ledger_entries
  for each statement execute function public.ledger_append_only();

-- ---------- Every group sums to 0 (checked at commit) ----------
-- security definer: at commit the caller may be 'authenticated', which RLS would blind
create or replace function public.ledger_check_balanced()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  v_sum numeric;
begin
  select coalesce(sum(amount_micro), 0) into v_sum from public.ledger_entries where group_id = new.group_id;
  if v_sum <> 0 then
    raise exception 'Ledger group % is not balanced (sum = %)', new.group_id, v_sum;
  end if;
  return null;
end;
$$;

drop trigger if exists ledger_balanced on public.ledger_entries;
create constraint trigger ledger_balanced after insert on public.ledger_entries
  deferrable initially deferred
  for each row execute function public.ledger_check_balanced();

-- ---------- Posting (internal) ----------
-- p_entries: [{"account": "...", "artist_id": "...", "amount_micro": 123, "song_id": "...", "memo": {...}}, ...]
-- Same idempotency key twice = the first group is returned and nothing is posted.
create or replace function public.post_ledger_group(
  p_key text, p_kind text, p_effective_at timestamptz, p_ref_type text, p_ref_id uuid,
  p_entries jsonb, p_memo jsonb default '{}'
)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_group uuid;
  e       jsonb;
begin
  insert into public.ledger_groups (idempotency_key, kind, ref_type, ref_id, effective_at, memo, created_by)
  values (p_key, p_kind, p_ref_type, p_ref_id, p_effective_at, coalesce(p_memo, '{}'), auth.uid())
  on conflict (idempotency_key) do nothing
  returning id into v_group;
  if v_group is null then
    select id into v_group from public.ledger_groups where idempotency_key = p_key;
    return v_group;
  end if;
  for e in select * from jsonb_array_elements(p_entries) loop
    if coalesce((e ->> 'amount_micro')::bigint, 0) <> 0 then
      insert into public.ledger_entries (group_id, account, artist_id, amount_micro, song_id, effective_at, memo)
      values (v_group, e ->> 'account', (e ->> 'artist_id')::uuid, (e ->> 'amount_micro')::bigint,
              (e ->> 'song_id')::uuid, p_effective_at, coalesce(e -> 'memo', '{}'));
    end if;
  end loop;
  return v_group;
end;
$$;
revoke execute on function public.post_ledger_group(text, text, timestamptz, text, uuid, jsonb, jsonb) from public, anon, authenticated;

-- HTG (numeric) -> micro-USD (bigint), exact numeric math, rounded to the nearest micro
create or replace function public.htg_to_micro(p_htg numeric, p_rate numeric)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select round(p_htg * 1000000 / p_rate)::bigint;
$$;

-- Bridge rate between the old HTG system and the ledger. It is FIXED (set once at
-- cutover, 145 confirmed by the owner) so that credits and debits of the same HTG
-- money always convert the same way, even if settings.htg_per_usd changes later.
-- There is no monthly platform fee in the ledger: paid plans replaced it (fee = 0).
alter table public.payout_settings add column if not exists ledger_htg_per_usd numeric(10, 2) not null default 145 check (ledger_htg_per_usd > 0);

create or replace function public.ledger_bridge_rate()
returns numeric
language sql
stable
security definer set search_path = ''
as $$
  select coalesce((select ledger_htg_per_usd from public.payout_settings where id), 145);
$$;

-- Post the exact opposite of an existing group (used for every correction).
-- It keeps the original accounting date, so it lands in the same month as what it cancels.
create or replace function public.reverse_ledger_group(p_orig_key text, p_new_key text, p_kind text, p_memo jsonb default '{}')
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  g       record;
  v_items jsonb;
begin
  select * into g from public.ledger_groups where idempotency_key = p_orig_key;
  if not found then
    return null;
  end if;
  select jsonb_agg(jsonb_build_object('account', e.account, 'artist_id', e.artist_id, 'amount_micro', -e.amount_micro,
                                      'song_id', e.song_id, 'memo', e.memo) order by e.id)
  into v_items
  from public.ledger_entries e where e.group_id = g.id;
  if v_items is null then
    return null;
  end if;
  return public.post_ledger_group(p_new_key, p_kind, g.effective_at, g.ref_type, g.ref_id, v_items,
                                  coalesce(p_memo, '{}') || jsonb_build_object('reverses', g.id));
end;
$$;
revoke execute on function public.reverse_ledger_group(text, text, text, jsonb) from public, anon, authenticated;

-- ---------- Feed 1: new earnings rows (donations, gifts, sales) ----------
create or replace function public.ledger_post_earning()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  v_rate  numeric := public.ledger_bridge_rate();
  v_micro bigint;
  v_kind  text;
begin
  v_micro := public.htg_to_micro(new.amount_htg, v_rate);
  if v_micro = 0 then
    return null;
  end if;
  v_kind := case
    when new.donation_id is not null then 'tip'
    when new.purchase_id is not null then 'sale'
    else 'gift'
  end;
  perform public.post_ledger_group(
    'earning:' || new.id, v_kind, new.earned_at, 'earning', new.id,
    jsonb_build_array(
      case when new.kind = 'artist'
        then jsonb_build_object('account', 'artist', 'artist_id', new.artist_id, 'amount_micro', v_micro)
        else jsonb_build_object('account', 'collaborators_payable', 'amount_micro', v_micro,
               'memo', jsonb_build_object('owner_id', new.artist_id, 'name', new.collaborator_name, 'role', new.collaborator_role,
                                          'phone', new.collaborator_phone, 'method', new.collaborator_method))
      end,
      jsonb_build_object('account', 'platform_receipts', 'amount_micro', -v_micro)
    ),
    jsonb_build_object('htg', new.amount_htg, 'htg_per_usd', v_rate)
  );
  return null;
end;
$$;

drop trigger if exists earnings_to_ledger on public.earnings;
create trigger earnings_to_ledger after insert on public.earnings
  for each row execute function public.ledger_post_earning();

-- An earnings row removed by the old system (donation un-verified, cascade...) is reversed
create or replace function public.ledger_reverse_earning()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  perform public.reverse_ledger_group('earning:' || old.id, 'earning-rev:' || old.id, 'adjustment',
                                      jsonb_build_object('reason', 'earnings row deleted'));
  return null;
end;
$$;

drop trigger if exists earnings_delete_to_ledger on public.earnings;
create trigger earnings_delete_to_ledger after delete on public.earnings
  for each row execute function public.ledger_reverse_earning();

-- ---------- Feed 2: old HTG withdrawals paid (and un-paid), collaborators paid ----------
create or replace function public.ledger_post_payout()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  v_rate  numeric := public.ledger_bridge_rate();
  v_micro bigint := public.htg_to_micro(new.amount_htg, public.ledger_bridge_rate());
  v_paid  integer;
  v_rev   integer;
begin
  select count(*) filter (where kind = 'payout'), count(*) filter (where kind = 'withdrawal_release')
  into v_paid, v_rev
  from public.ledger_groups where ref_type = 'payout' and ref_id = new.id;

  if new.status = 'paid' and old.status is distinct from 'paid' and v_paid = v_rev then
    perform public.post_ledger_group(
      'payout:' || new.id || ':' || v_paid, 'payout', coalesce(new.processed_at, now()), 'payout', new.id,
      jsonb_build_array(
        jsonb_build_object('account', 'artist', 'artist_id', new.artist_id, 'amount_micro', -v_micro),
        jsonb_build_object('account', 'cash_out', 'amount_micro', v_micro)
      ),
      jsonb_build_object('htg', new.amount_htg, 'htg_per_usd', v_rate, 'method', new.method, 'reference', new.reference)
    );
  elsif old.status = 'paid' and new.status is distinct from 'paid' and v_paid > v_rev then
    -- Marked paid by mistake: give the money back to the artist
    perform public.reverse_ledger_group('payout:' || new.id || ':' || (v_paid - 1),
                                        'payout-rev:' || new.id || ':' || v_rev, 'withdrawal_release',
                                        jsonb_build_object('reason', 'payout status changed from paid to ' || new.status));
  end if;
  return null;
end;
$$;

drop trigger if exists payouts_to_ledger on public.payouts;
create trigger payouts_to_ledger after update of status on public.payouts
  for each row execute function public.ledger_post_payout();

create or replace function public.ledger_post_collaborator_paid()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  v_micro bigint;
begin
  if new.kind = 'collaborator' and new.paid_at is not null and old.paid_at is null then
    -- Only collaborator money that entered the ledger (earnings created after the cutover)
    select -e.amount_micro into v_micro
    from public.ledger_groups g join public.ledger_entries e on e.group_id = g.id
    where g.idempotency_key = 'earning:' || new.id and e.account = 'platform_receipts';
    if v_micro is not null and v_micro > 0 then
      perform public.post_ledger_group(
        'collab-paid:' || new.id, 'collaborator_payout', new.paid_at, 'earning', new.id,
        jsonb_build_array(
          jsonb_build_object('account', 'collaborators_payable', 'amount_micro', -v_micro),
          jsonb_build_object('account', 'cash_out', 'amount_micro', v_micro)
        ),
        jsonb_build_object('reference', new.paid_reference)
      );
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists earnings_collab_paid_to_ledger on public.earnings;
create trigger earnings_collab_paid_to_ledger after update of paid_at on public.earnings
  for each row execute function public.ledger_post_collaborator_paid();

-- ---------- Feed 3: valid streams (split like donations) ----------
-- Note: collaborator shares of streams accumulate in collaborators_payable (memo has
-- the split id); paying them out is part of the phase 5 admin tools.
alter table public.valid_streams add column if not exists ledger_group_id uuid;
create index if not exists valid_streams_unposted_idx on public.valid_streams (song_id, day) where status = 'valid' and ledger_group_id is null;

-- Split p_total micro-USD of a song between collaborators, featured artists and the owner.
-- Every share is floored; the owner receives the remainder, so the parts add up exactly.
-- Shares are capped at what is left, so splits above 100% can never unbalance a group.
create or replace function public.stream_split_entries(p_song uuid, p_total bigint)
returns jsonb
language plpgsql
stable
security definer set search_path = ''
as $$
declare
  v_owner  uuid;
  v_used   bigint := 0;
  v_amount bigint;
  v_out    jsonb := '[]';
  s        record;
begin
  select artist_id into v_owner from public.songs where id = p_song;
  for s in select * from public.song_splits where song_id = p_song order by created_at, id loop
    v_amount := least(floor(p_total * s.percentage / 100)::bigint, p_total - v_used);
    if v_amount > 0 then
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'account', 'collaborators_payable', 'amount_micro', v_amount, 'song_id', p_song,
        'memo', jsonb_build_object('owner_id', v_owner, 'split_id', s.id, 'name', s.collaborator_name, 'role', s.collaborator_role,
                                   'phone', s.collaborator_phone, 'method', s.collaborator_method, 'percentage', s.percentage)));
      v_used := v_used + v_amount;
    end if;
  end loop;
  for s in
    select sa.artist_id, sa.split_percentage from public.song_artists sa
    where sa.song_id = p_song and sa.split_percentage > 0 and sa.artist_id <> v_owner
    order by sa.created_at, sa.artist_id
  loop
    v_amount := least(floor(p_total * s.split_percentage / 100)::bigint, p_total - v_used);
    if v_amount > 0 then
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'account', 'artist', 'artist_id', s.artist_id, 'amount_micro', v_amount, 'song_id', p_song,
        'memo', jsonb_build_object('role', 'featuring', 'percentage', s.split_percentage)));
      v_used := v_used + v_amount;
    end if;
  end loop;
  if p_total - v_used > 0 then
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'account', 'artist', 'artist_id', v_owner, 'amount_micro', p_total - v_used, 'song_id', p_song,
      'memo', jsonb_build_object('role', 'owner')));
  end if;
  return v_out;
end;
$$;
revoke execute on function public.stream_split_entries(uuid, bigint) from public, anon, authenticated;

-- Post every valid stream not yet in the ledger, one group per (song, day, rate) batch.
-- Idempotent: streams are marked with their group in the same transaction, and the
-- key is derived from the exact set of stream ids. A failing batch is skipped (and
-- retried next run) without blocking the others.
create or replace function public.post_stream_earnings()
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  b       record;
  v_group uuid;
  v_n     integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('upmizik-post-stream-earnings', 0)) then
    return 0;
  end if;
  for b in
    select v.song_id, v.day, v.rate_micro, array_agg(v.id order by v.id) as ids, count(*) as n
    from public.valid_streams v
    where v.status = 'valid' and v.ledger_group_id is null
    group by v.song_id, v.day, v.rate_micro
    order by v.day, v.song_id
    limit 5000
  loop
    begin
      v_group := public.post_ledger_group(
        'streams:' || b.song_id || ':' || b.day || ':' || b.rate_micro || ':' || md5(array_to_string(b.ids, ',')),
        'stream_earning',
        ((b.day::timestamp + interval '12 hours') at time zone 'America/Port-au-Prince'),
        'song', b.song_id,
        public.stream_split_entries(b.song_id, b.n * b.rate_micro)
          || jsonb_build_array(jsonb_build_object('account', 'stream_pool', 'amount_micro', -(b.n * b.rate_micro), 'song_id', b.song_id)),
        jsonb_build_object('streams', b.n, 'rate_micro', b.rate_micro, 'day', b.day)
      );
      set constraints public.ledger_balanced immediate;   -- check this batch now, not at commit
      set constraints public.ledger_balanced deferred;
      update public.valid_streams set ledger_group_id = v_group where id = any (b.ids);
      v_n := v_n + 1;
    exception when others then
      set constraints public.ledger_balanced deferred;
      raise warning 'post_stream_earnings: batch song % day % skipped: %', b.song_id, b.day, sqlerrm;
    end;
  end loop;
  return v_n;
end;
$$;
revoke execute on function public.post_stream_earnings() from public, anon, authenticated;

-- The 15-minute job now also posts stream earnings
create or replace function public.run_stream_jobs()
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Port-au-Prince')::date;
begin
  perform public.refresh_stream_daily(v_today - 1, v_today);
  perform public.post_stream_earnings();
  delete from public.tracking_hits where bucket < now() - interval '2 hours';
end;
$$;
revoke execute on function public.run_stream_jobs() from public, anon, authenticated;

-- ---------- Feed 4: one-time opening balances from the old HTG system ----------
-- Per artist: (earned in closed months - fees - paid withdrawals) dated before this month,
-- and (earned this month) dated now. Pending withdrawals are not posted: the balance
-- function subtracts them, and they are posted when the admin marks them paid (feed 2).
create or replace function public.ledger_open_balances()
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  a        record;
  v_rate   numeric := public.ledger_bridge_rate();
  v_month  timestamptz := public.current_month_start();
  v_closed bigint;
  v_curr   bigint;
  v_n      integer := 0;
begin
  for a in
    with mine as (
      select e.artist_id, e.amount_htg, e.earned_at from public.earnings e where e.kind = 'artist'
    ), months as (
      select artist_id, date_trunc('month', earned_at at time zone 'America/Port-au-Prince') as m, sum(amount_htg) as total
      from mine where earned_at < v_month group by 1, 2
    ), ids as (
      select artist_id from mine union select artist_id from public.payouts where status = 'paid'
    )
    select i.artist_id,
           coalesce((select sum(total - least(total, public.monthly_fee_htg())) from months m where m.artist_id = i.artist_id), 0)
             - coalesce((select sum(amount_htg) from public.payouts p where p.artist_id = i.artist_id and p.status = 'paid'), 0) as closed_htg,
           coalesce((select sum(amount_htg) from mine x where x.artist_id = i.artist_id and x.earned_at >= v_month), 0) as current_htg
    from ids i
  loop
    v_closed := public.htg_to_micro(a.closed_htg, v_rate);
    v_curr := public.htg_to_micro(a.current_htg, v_rate);
    if v_closed <> 0 then
      perform public.post_ledger_group('opening:' || a.artist_id || ':closed', 'opening_balance', v_month - interval '1 second',
        'artist', a.artist_id,
        jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', a.artist_id, 'amount_micro', v_closed),
                          jsonb_build_object('account', 'opening', 'amount_micro', -v_closed)),
        jsonb_build_object('htg', a.closed_htg, 'htg_per_usd', v_rate));
    end if;
    if v_curr <> 0 then
      perform public.post_ledger_group('opening:' || a.artist_id || ':current', 'opening_balance', now(),
        'artist', a.artist_id,
        jsonb_build_array(jsonb_build_object('account', 'artist', 'artist_id', a.artist_id, 'amount_micro', v_curr),
                          jsonb_build_object('account', 'opening', 'amount_micro', -v_curr)),
        jsonb_build_object('htg', a.current_htg, 'htg_per_usd', v_rate));
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
revoke execute on function public.ledger_open_balances() from public, anon, authenticated;

-- ---------- Balances (always derived) ----------
-- available = everything on the artist account
--   - earnings dated this month, net of their reversals (withdrawable after the month closes)
--   - stream earnings not yet confirmed by a month close (the pool may still reduce them;
--     phase 4 adds the close and releases them)
--   - pending withdrawals of the old HTG system
-- Payouts and manual negative adjustments apply immediately.
drop function if exists public.artist_balance_usd(uuid);
create function public.artist_balance_usd(p_artist_id uuid)
returns table (
  lifetime_micro              bigint,   -- all earnings ever, net of reversals (+ opening)
  this_month_micro            bigint,   -- credits dated this month
  streams_month_micro         bigint,   -- of which streams (estimate)
  streams_pending_close_micro bigint,   -- stream earnings waiting for a month close
  pending_withdrawal_micro    bigint,   -- old HTG withdrawals requested, not yet paid
  paid_out_micro              bigint,   -- withdrawals paid
  available_micro             bigint    -- withdrawable now
)
language sql
stable
security definer set search_path = ''
as $$
  with e as (
    select le.amount_micro, le.effective_at, g.kind,
           -- held this month: earnings and reversals of earnings (not manual debits)
           (g.kind in ('opening_balance', 'tip', 'gift', 'sale', 'stream_earning', 'pool_adjustment')
            or (g.kind = 'adjustment' and g.memo ? 'reverses')) as is_earning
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
      coalesce(sum(amount_micro) filter (where kind = 'stream_earning' and effective_at < (select start from m)), 0)::bigint as streams_closed_unconfirmed,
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
revoke execute on function public.artist_balance_usd(uuid) from public, anon;
grant execute on function public.artist_balance_usd(uuid) to authenticated;

-- Admin sanity check: every account total, and the grand total (must be 0)
create or replace function public.admin_ledger_totals()
returns table (account text, total_micro bigint, entries bigint)
language plpgsql
stable
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return query
    select coalesce(le.account, 'TOTAL'), sum(le.amount_micro)::bigint, count(*)
    from public.ledger_entries le
    group by rollup (le.account)
    order by le.account nulls last;
end;
$$;
revoke execute on function public.admin_ledger_totals() from public, anon;
grant execute on function public.admin_ledger_totals() to authenticated;

-- ---------- Go live ----------
-- Monthly stream budget chosen by the owner: USD 100; bridge rate 145 HTG/USD
update public.payout_settings
set monthly_stream_budget_micro = 100000000, ledger_htg_per_usd = 145, updated_at = now()
where id;

-- Opening balances at the bridge rate
select public.ledger_open_balances();

-- Streams validated since phase 1 went live
select public.post_stream_earnings();
