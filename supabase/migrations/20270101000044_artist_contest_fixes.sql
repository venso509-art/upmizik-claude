-- =====================================================================
-- ARTIST CONTEST: korije 3 ti twou revizyon an jwenn
--  1. Yon atis pa ka chanje chante konkou a lè l mete l nan achiv si fanatik yo deja
--     voye don pou li (sa t ap kite l kontoune règ "1 chante pa mwa" a).
--     Chante efase nèt: li ka toujou chwazi yon lòt.
--  2. Klasman an pa montre chante ki nan achiv (song_id/song_title = null): bouton
--     "Sipòte" a pa parèt pou yon chante ki pa ka resevwa don.
--  3. contest_active_entry: sèlman atis apwouve, ak chante ki disponib.
-- =====================================================================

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
  -- Chante a fèmen pou tout mwa a. Atis la ka chwazi yon lòt SÈLMAN si chante a efase,
  -- oswa si li nan achiv epi pèsonn poko voye don konkou pou li (pa gen chanjman chante apre don yo).
  insert into public.artist_contest_entries as x (month, artist_id, song_id)
  values (v_month, v_uid, p_song)
  on conflict (month, artist_id) do update set song_id = excluded.song_id
    where x.song_id is null
       or (not exists (select 1 from public.songs s where s.id = x.song_id and s.archived_at is null)
           and not exists (select 1 from public.donations d where d.contest_entry_id = x.id))
  returning id into v_id;
  if v_id is null then
    if exists (select 1 from public.artist_contest_entries x join public.songs s on s.id = x.song_id
               where x.month = v_month and x.artist_id = v_uid and s.archived_at is not null) then
      raise exception 'Chante konkou ou a nan achiv, men fanatik yo deja sipòte l. Retire l nan achiv pou kontinye.';
    end if;
    raise exception 'Ou deja nan Artist Contest mwa sa a. Chante a pa ka chanje jiska fen mwa a.';
  end if;
  return v_id;
end;
$$;
revoke execute on function public.contest_join(uuid) from public, anon;
grant execute on function public.contest_join(uuid) to authenticated;

create or replace function public.contest_leaderboard(p_month date default null)
returns table (
  entry_id     uuid,
  artist_id    uuid,
  artist_name  text,
  avatar_url   text,
  is_verified  boolean,
  song_id      uuid,
  song_title   text,
  total_usd    numeric,
  donations    integer,
  finalized    boolean,
  tier         smallint
)
language sql
stable
security definer set search_path = ''
as $$
  select e.id, e.artist_id, p.display_name, p.avatar_url, p.is_verified,
         s.id, s.title,
         coalesce(e.final_total_usd, (select coalesce(sum(d.amount_usd), 0) from public.donations d
                                      where d.contest_entry_id = e.id and d.status = 'verified')),
         coalesce(e.final_donations, (select count(*)::int from public.donations d
                                      where d.contest_entry_id = e.id and d.status = 'verified')),
         e.finalized_at is not null,
         e.tier
  from public.artist_contest_entries e
  join public.profiles p on p.id = e.artist_id
  left join public.songs s on s.id = e.song_id and s.archived_at is null
  where e.month = coalesce(p_month, public.contest_current_month())
    and p.status = 'approved'
  order by 8 desc, e.created_at;
$$;
grant execute on function public.contest_leaderboard(date) to anon, authenticated;

create or replace function public.contest_active_entry(p_artist uuid)
returns table (entry_id uuid, song_id uuid, total_usd numeric)
language sql
stable
security definer set search_path = ''
as $$
  select e.id, e.song_id,
         (select coalesce(sum(d.amount_usd), 0) from public.donations d where d.contest_entry_id = e.id and d.status = 'verified')
  from public.artist_contest_entries e
  join public.profiles p on p.id = e.artist_id and p.status = 'approved'
  join public.songs s on s.id = e.song_id and s.archived_at is null
  where e.artist_id = p_artist and e.month = public.contest_current_month();
$$;
grant execute on function public.contest_active_entry(uuid) to anon, authenticated;
