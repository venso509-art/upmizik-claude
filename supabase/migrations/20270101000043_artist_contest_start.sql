-- =====================================================================
-- ARTIST CONTEST: dat kòmansman (premye konkou a: 1 janvye 2027)
--  * settings.contest_start_month: premye mwa konkou a. Admin ka chanje l.
--  * contest_join refize antre yo anvan dat sa a.
--  * Tès yo ka mete dat la pi bonè andedan tranzaksyon yo (rollback).
-- =====================================================================

alter table public.settings
  add column if not exists contest_start_month date not null default date '2027-01-01'
    check (extract(day from contest_start_month) = 1);

create or replace function public.contest_start_month()
returns date
language sql
stable
security definer set search_path = ''
as $$
  select coalesce((select contest_start_month from public.settings where id), date '2027-01-01');
$$;
grant execute on function public.contest_start_month() to anon, authenticated;

create or replace function public.contest_join(p_song uuid)
returns uuid
language plpgsql
security definer set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_month date := public.contest_current_month();
  v_id    uuid;
begin
  if v_uid is null then
    raise exception 'Ou dwe konekte';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid and role = 'artist' and status = 'approved') then
    raise exception 'Se atis ki gen kont apwouve sèlman ki ka antre nan Artist Contest la';
  end if;
  if v_month < public.contest_start_month() then
    raise exception 'Artist Contest la ap kòmanse %. Tounen jou sa a pou w antre.',
      to_char(public.contest_start_month(), 'DD/MM/YYYY');
  end if;
  if not exists (select 1 from public.songs where id = p_song and artist_id = v_uid and archived_at is null) then
    raise exception 'Chante sa a pa egziste oswa se pa pa w';
  end if;
  if exists (select 1 from public.artist_contest_entries
             where artist_id = v_uid and song_id = p_song and month = (v_month - interval '1 month')::date) then
    raise exception 'Ou te deja patisipe ak chante sa a mwa pase. Chwazi yon lòt chante (ou ka tounen avè l pita).';
  end if;
  -- Chante a fèmen pou tout mwa a, SOF si chante konkou a efase oswa achive: lè sa a atis la ka chwazi yon lòt
  insert into public.artist_contest_entries as x (month, artist_id, song_id)
  values (v_month, v_uid, p_song)
  on conflict (month, artist_id) do update set song_id = excluded.song_id
    where x.song_id is null
       or not exists (select 1 from public.songs s where s.id = x.song_id and s.archived_at is null)
  returning id into v_id;
  if v_id is null then
    raise exception 'Ou deja nan Artist Contest mwa sa a. Chante a pa ka chanje jiska fen mwa a.';
  end if;
  return v_id;
end;
$$;
revoke execute on function public.contest_join(uuid) from public, anon;
grant execute on function public.contest_join(uuid) to authenticated;
