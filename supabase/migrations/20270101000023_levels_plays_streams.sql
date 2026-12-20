-- =====================================================================
-- TROFE AK NIVO: EKOUT + STREAM (desizyon Venso)
-- Anvan: disk sètifikasyon yo ak nivo atis yo te konte ekout sèlman (1 pa moun ki konekte).
-- Kounye a: ekout + stream (menm chif ak Top 10 la), ak papòt ki pi wo:
--   Disk chante:   Ajan 2 500 · Lò 10 000 · Platin 25 000 · Diaman 250 000   (src/lib/trophies.ts)
--   Nivo atis:     Kalifye pou ✓ 1 000 · Bwonz 2 500 · Ajan 10 000 · Lò 25 000 · Platin 250 000
--   Plak fizik:    Ajan, Lò, Platin (toujou ak omwen $100 don)
-- Pèsonn pa pèdi yon nivo li te deja genyen: chak ansyen nivo konvèti nan menm non an.
-- =====================================================================

-- 1. Nouvo papòt yo
create or replace function public.play_thresholds() returns numeric[] language sql immutable as $$
  select array[1000, 2500, 10000, 25000, 250000]::numeric[]
$$;

create or replace function public.level_name(p_kind public.level_kind, p_threshold numeric)
returns text
language sql
immutable
as $$
  select case
    when p_kind = 'donations' then case p_threshold
      when 50 then '🔥 Zetwal k ap monte' when 150 then '⭐ Zetwal' when 300 then '💎 Diaman' when 1000 then '👑 Lejand' end
    else case p_threshold
      when 1000 then '🎯 Kalifye pou ✓' when 2500 then '🥉 Bwonz' when 10000 then '🥈 Ajan'
      when 25000 then '🥇 Lò' when 250000 then '💿 Platin' end
  end;
$$;

-- 2. Ansyen nivo yo (500/1000/3000/10000/100000) → menm non an nan nouvo papòt yo.
--    Nou fè l an 2 etap pou evite konfli ak kontrent unique la (1000 ak 10000 egziste nan 2 lis yo).
update public.artist_level_events
set threshold = -threshold
where kind = 'plays';

update public.artist_level_events
set threshold = case -threshold
  when 500 then 1000
  when 1000 then 2500
  when 3000 then 10000
  when 10000 then 25000
  when 100000 then 250000
  else -threshold
end
where kind = 'plays' and threshold < 0;

-- 3. Total atis la: ekout + stream
create or replace function public.artist_totals(p_artist_id uuid)
returns table (donations_usd numeric, plays bigint)
language sql
stable
security definer set search_path = ''
as $$
  select
    coalesce((select sum(amount_usd) from public.donations where artist_id = p_artist_id and status = 'verified'), 0),
    coalesce((select sum(play_count + streams) from public.songs where artist_id = p_artist_id), 0)::bigint;
$$;

-- 4. Mesaj nouvo nivo a + plak (Ajan = 10 000 kounye a)
create or replace function public.refresh_artist_levels(p_artist_id uuid)
returns void
language plpgsql
security definer set search_path = ''
as $$
declare
  v_tot record;
  t     numeric;
  v_new integer;
begin
  select * into v_tot from public.artist_totals(p_artist_id);

  foreach t in array public.donation_thresholds() loop
    if v_tot.donations_usd >= t then
      insert into public.artist_level_events (artist_id, kind, threshold)
      values (p_artist_id, 'donations', t)
      on conflict (artist_id, kind, threshold) do nothing;
      get diagnostics v_new = row_count;
      if v_new > 0 then
        perform public.notify(p_artist_id, 'account', 'Nouvo nivo: ' || public.level_name('donations', t),
          'Fanatik ou yo voye plis pase $' || t || ' don ba ou sou UpMizik. Bravo!', '/dashboard');
      end if;
    end if;
  end loop;

  foreach t in array public.play_thresholds() loop
    if v_tot.plays >= t then
      insert into public.artist_level_events (artist_id, kind, threshold)
      values (p_artist_id, 'plays', t)
      on conflict (artist_id, kind, threshold) do nothing;
      get diagnostics v_new = row_count;
      if v_new > 0 then
        perform public.notify(p_artist_id, 'account', 'Nouvo nivo: ' || public.level_name('plays', t),
          'Mizik ou depase ' || to_char(t, 'FM999G999') || ' ekout + stream sou UpMizik.'
            || case when t >= 10000 then E'\nNivo sa a gen yon plak fizik (si w gen omwen $100 don).' else '' end,
          '/dashboard');
      end if;
    end if;
  end loop;
end;
$$;
revoke execute on function public.refresh_artist_levels(uuid) from public, anon, authenticated;

-- 5. Deklanche tou lè stream yo monte (pa sèlman ekout)
create or replace function public.levels_on_play()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  if new.play_count > old.play_count or new.streams > old.streams then
    perform public.refresh_artist_levels(new.artist_id);
  end if;
  return new;
end;
$$;

drop trigger if exists songs_levels on public.songs;
create trigger songs_levels
  after update of play_count, streams on public.songs
  for each row execute function public.levels_on_play();

-- 6. Plak: Ajan (10 000) ak plis
create or replace function public.mark_plaque_shipped(p_event_id uuid, p_note text)
returns void
language plpgsql
security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Se sèlman admin ki ka fè sa';
  end if;
  update public.artist_level_events
  set plaque_shipped_at = now(), plaque_note = nullif(trim(p_note), '')
  where id = p_event_id and kind = 'plays' and threshold >= 10000 and plaque_shipped_at is null;

  insert into public.notifications (user_id, type, title, body, link)
  select e.artist_id, 'account', 'Plak ou an sou wout!',
         'Ekip UpMizik la voye plak ' || public.level_name('plays', e.threshold) || ' ou a.'
           || coalesce(E'\n' || nullif(trim(p_note), ''), ''),
         '/dashboard'
  from public.artist_level_events e where e.id = p_event_id;
end;
$$;

-- 7. Chif trofe yo (piblik): ekout + stream
create or replace function public.artist_trophy_stats(p_artist uuid)
returns table (
  songs           integer,
  best_song_plays integer,  -- chante ki pi koute a (ekout + stream)
  total_plays     bigint,   -- ekout + stream tout chante yo
  likes           bigint,
  comments        bigint,
  donations       bigint,
  donors          bigint,
  fans            bigint,
  in_top3         boolean,
  in_top10        boolean,
  is_verified     boolean,
  approved_at     timestamptz
)
language sql
stable
security definer set search_path = ''
as $$
  with a as (
    select id, is_verified, approved_at
    from public.profiles
    where id = p_artist and role = 'artist' and status = 'approved' and archived_at is null
  ),
  s as (
    select id, play_count + streams as total from public.songs where artist_id = p_artist and archived_at is null
  )
  select
    (select count(*) from s)::integer,
    coalesce((select max(total) from s), 0)::integer,
    coalesce((select sum(total) from s), 0)::bigint,
    (select count(*) from public.song_likes l where l.song_id in (select id from s)),
    (select count(*) from public.comments c where c.song_id in (select id from s)),
    (select count(*) from public.donations d where d.artist_id = p_artist and d.status = 'verified'),
    (select count(distinct lower(d.contact_value)) from public.donations d where d.artist_id = p_artist and d.status = 'verified'),
    (select count(distinct p.user_id) from public.song_plays p where p.artist_id = p_artist and p.is_real and p.user_id is not null),
    exists (select 1 from public.top_songs t where t.song_id in (select id from s)),
    exists (
      select 1 from public.top10_songs(array(select song_id from public.top_songs)) t
      where t.song_id in (select id from s)
    ),
    a.is_verified,
    a.approved_at
  from a;
$$;
grant execute on function public.artist_trophy_stats(uuid) to anon, authenticated;

-- 8. Atis ki depase yon nouvo papòt ak nouvo kalkil la: anrejistre l (san notifikasyon pou istorik la)
insert into public.artist_level_events (artist_id, kind, threshold, reached_at)
select a.id, 'plays', t, now()
from public.profiles a
cross join lateral public.artist_totals(a.id) tot
cross join unnest(public.play_thresholds()) t
where a.role = 'artist' and tot.plays >= t
on conflict (artist_id, kind, threshold) do nothing;
