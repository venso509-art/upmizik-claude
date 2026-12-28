-- Chanjman sa a te aplike dirèkteman sou baz done a (27 desanm), san fichye nan pwojè a.
-- Fichye sa a rekipere l nan istwa migrasyon yo pou pwojè a ak baz done a rete menm jan.
CREATE OR REPLACE FUNCTION public.run_stream_jobs()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_local timestamp := now() at time zone 'America/Port-au-Prince';
  v_today date := (now() at time zone 'America/Port-au-Prince')::date;
begin
  perform public.refresh_stream_daily(v_today - 1, v_today);
  begin
    perform public.expire_stream_reviews();
  exception when others then
    raise warning 'expire_stream_reviews failed: %', sqlerrm;
  end;
  perform public.post_stream_earnings();
  if v_local >= date_trunc('month', v_local) + interval '6 hours' then
    perform public.create_stream_close_draft(m) from public.stream_months_to_close() m;
  end if;
  begin
    perform public.send_payout_day_reminder();
  exception when others then
    raise warning 'send_payout_day_reminder failed: %', sqlerrm;
  end;
  begin
    perform public.cleanup_stream_sessions();
  exception when others then
    raise warning 'cleanup_stream_sessions failed: %', sqlerrm;
  end;
  delete from public.tracking_hits where bucket < now() - interval '2 hours';
end;
$function$;
