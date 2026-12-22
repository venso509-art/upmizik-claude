-- =====================================================================
-- 1. Menm chif "ekout" toupatou: songs.listen_count = tout koute yo
--    (menm bagay ak sa paj chante a te montre via song_public_counts).
--    play_count (moun inik) rete pou Top 10 ak nivo yo, pou pèsonn pa triche.
-- 2. Sekirite: atis la pa ka chanje kontè chante li yo ditou ankò
--    (anvan, li te ka ajoute +1 otan fwa li vle ak yon UPDATE dirèk).
--    Se sèlman fonksyon baz done a (security definer) oswa yon admin ki ka chanje yo.
-- =====================================================================

-- ---------- 1. Nouvo kolòn + ranpli l ak koute ki deja la yo ----------
alter table public.songs add column if not exists listen_count bigint not null default 0;

update public.songs s
set listen_count = c.n
from (select song_id, count(*) as n from public.song_plays group by song_id) c
where c.song_id = s.id;

-- Chak nouvo koute (yon liy nan song_plays) → +1
create or replace function public.song_plays_listen_count()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  update public.songs set listen_count = listen_count + 1 where id = new.song_id;
  return null;
end;
$$;
revoke execute on function public.song_plays_listen_count() from public, anon, authenticated;

drop trigger if exists song_plays_listen_count on public.song_plays;
create trigger song_plays_listen_count
  after insert on public.song_plays
  for each row execute function public.song_plays_listen_count();

-- ---------- 2. Gad kontè yo ----------
-- SECURITY INVOKER espre: current_user = 'authenticated'/'anon' lè yon moun fè UPDATE
-- dirèkteman nan API a, men se pwopriyetè fonksyon an lè UPDATE la soti nan yon
-- fonksyon security definer (confirm_play, record_stream, record_share, trigger ki anwo a).
create or replace function public.songs_share_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.share_count := 0;
    new.streams := 0;
    new.play_count := 0;
    new.listen_count := 0;
    return new;
  end if;
  if current_user in ('anon', 'authenticated') and not public.is_admin() then
    if new.share_count is distinct from old.share_count
       or new.streams is distinct from old.streams
       or new.play_count is distinct from old.play_count
       or new.listen_count is distinct from old.listen_count then
      raise exception 'Ou pa ka chanje kontè chante a (ekout, stream, pataj).' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- ---------- 3. Paj chante a li menm kolòn nan (pi rapid, menm chif) ----------
create or replace function public.song_public_counts(p_song_ids uuid[])
returns table (song_id uuid, listens bigint, streams bigint)
language sql
stable
security definer set search_path = ''
as $$
  select s.id,
         s.listen_count,
         (select count(*) from public.valid_streams v
           where v.song_id = s.id and v.status in ('valid', 'unpaid_plan'))
  from public.songs s
  where s.id = any (p_song_ids[1:100])
    and s.archived_at is null;
$$;
revoke execute on function public.song_public_counts(uuid[]) from public;
grant execute on function public.song_public_counts(uuid[]) to anon, authenticated;
