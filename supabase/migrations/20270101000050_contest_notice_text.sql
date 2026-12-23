-- =====================================================================
-- Artist Contest: tèks notifikasyon rezilta a ($100+) vin klè.
-- Anvan: "Ou jwenn 90 % sou tout lajan konkou a" (moun te ka kwè se lajan
-- tout konkou a). Kounye a: atis la kenbe 90 % sou PWÒP don konkou li yo
-- olye 85 %. Kalkil la menm pa chanje ditou (5 % sou total don atis la).
-- =====================================================================

create or replace function public.contest_finalize_due()
returns integer
language plpgsql
security definer set search_path = ''
as $$
declare
  m       record;
  e       record;
  v_count integer := 0;
  v_total numeric;
  v_n     integer;
  v_tier  smallint;
  v_bonus bigint;
  v_days  integer;
  v_until timestamptz;
  v_month_end timestamptz;
begin
  for m in
    select distinct month from public.artist_contest_entries
    where finalized_at is null and month < public.contest_current_month()
    order by month
  loop
    v_month_end := ((m.month + interval '1 month')::timestamp) at time zone 'America/Port-au-Prince';
    if now() < v_month_end + interval '7 days'
       and exists (select 1 from public.donations d join public.artist_contest_entries x on x.id = d.contest_entry_id
                   where x.month = m.month and d.status = 'pending') then
      continue;  -- admin poko fin valide don dènye jou yo
    end if;

    for e in
      select * from public.artist_contest_entries where month = m.month and finalized_at is null for update
    loop
      select coalesce(sum(amount_usd), 0), count(*)::int into v_total, v_n
      from public.donations where contest_entry_id = e.id and status = 'verified';
      v_tier := case when v_total >= 100 then 2 when v_total >= 50 then 1 else 0 end;
      v_bonus := null;
      v_until := null;

      -- $100+: UpMizik remèt 5 % (85 % → 90 %) sou don konkou atis la
      if v_tier = 2 then
        v_bonus := round(v_total * 0.05 * 1000000)::bigint;
        perform public.post_ledger_group(
          'contest_bonus:' || e.id, 'contest_bonus', now(), 'artist_contest_entry', e.id,
          jsonb_build_array(
            jsonb_build_object('account', 'artist', 'artist_id', e.artist_id, 'amount_micro', v_bonus, 'song_id', e.song_id),
            jsonb_build_object('account', 'platform_receipts', 'amount_micro', -v_bonus)
          ),
          jsonb_build_object('month', e.month, 'total_usd', v_total, 'rate', '90/10')
        );
      end if;

      -- $50+: Boost sou chante konkou a (2 oswa 7 jou), si chante a toujou la
      if v_tier >= 1 then
        v_days := case when v_tier = 2 then 7 else 2 end;
        perform set_config('upmizik.boost_admin', '1', true);
        update public.songs
        set is_boosted = true, boost_type = 'mizik', boost_days = v_days,
            boost_expires_at = greatest(coalesce(boost_expires_at, now()), now()) + make_interval(days => v_days)
        where id = e.song_id and archived_at is null
        returning boost_expires_at into v_until;
        perform set_config('upmizik.boost_admin', '', true);
        if v_until is not null then
          insert into public.boost_purchases (artist_id, boost_type, target_id, plan_id, amount, duration_days, method,
                                              proof_path, status, starts_at, expires_at, source, reviewed_at)
          values (e.artist_id, 'mizik', e.song_id, null, 0, v_days, null, null, 'active', now(), v_until, 'contest', now());
        end if;
      end if;

      update public.artist_contest_entries
      set finalized_at = now(), final_total_usd = v_total, final_donations = v_n, tier = v_tier,
          bonus_micro = v_bonus, boost_until = v_until
      where id = e.id;

      perform public.notify(e.artist_id, 'account', 'Rezilta Artist Contest',
        case v_tier
          when 2 then 'Bravo! Ou ranmase $' || to_char(v_total, 'FM999999990.00') || '. Ou jwenn 7 jou Boost, epi ou kenbe 90 % sou don konkou ou yo olye 85 % (bonis 5 % la deja nan balans ou).'
          when 1 then 'Bravo! Ou ranmase $' || to_char(v_total, 'FM999999990.00') || '. Ou jwenn 2 jou Boost sou chante konkou a.'
          else 'Artist Contest la fini. Ou ranmase $' || to_char(v_total, 'FM999999990.00') || '. Antre ankò mwa sa a ak yon lòt chante!'
        end,
        '/dashboard#konkou');
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end;
$$;
revoke execute on function public.contest_finalize_due() from public, anon, authenticated;
