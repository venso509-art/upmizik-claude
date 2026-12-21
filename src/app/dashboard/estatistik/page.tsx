import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { parseRange, summarizeDaily, type TopSongRow } from "@/lib/stats";
import { DashboardTabs } from "@/components/dashboard/DashboardTabs";
import { DailyChart } from "@/components/stats/DailyChart";
import { RangeFilter } from "@/components/stats/RangeFilter";
import { RankList } from "@/components/stats/RankList";
import { AdvancedStats, AdvancedStatsLocked } from "@/components/stats/AdvancedStats";
import { getT } from "@/lib/i18n/server";
import { Rich } from "@/components/Rich";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t("Estatistik")} | UpMizik` };
}

type ListenRow = {
  song_id: string;
  title: string;
  listens: number;
  streams: number;
  visitors: number;
  visitors_30s: number;
  short: number;
  own: number;
  daily_limit: number;
  review: number;
  other: number;
  listened_seconds: number;
  avg_seconds: number;
  timed_listens: number;
};

// 3725 s -> "1 h 2 min", 125 s -> "2 min 5 s", 40 s -> "40 s"
function longTime(total: number) {
  const s = Math.max(0, Math.round(total));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${s % 60} s`;
  return `${s} s`;
}

// 95 s -> "1:35"
function clock(total: number) {
  const s = Math.max(0, Math.round(total));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function Metric({ icon, label, value, hint }: { icon: string; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
      <p className="text-sm text-zinc-400">
        {icon} {label}
      </p>
      <p className="mt-2 text-3xl font-extrabold tracking-tight text-white">{value}</p>
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

export default async function ArtistStatsPage(props: { searchParams: Promise<{ jou?: string }> }) {
  const searchParams = await props.searchParams;
  const t = await getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");

  const { data: profile } = await supabase.from("profiles").select("role, status").eq("id", user.id).single();
  if (profile?.role !== "artist" || profile.status !== "approved") redirect("/dashboard");

  const days = parseRange(searchParams.jou);
  // Avantaj Pro: estatistik avanse
  const { data: proAnalytics } = await supabase.rpc("has_pro_analytics", { p_user: user.id });
  const [dailyRes, topRes, listenRes, sourceRes] = await Promise.all([
    supabase.rpc("play_stats_daily", { p_days: days, p_artist_id: user.id }),
    supabase.rpc("top_songs_period", { p_days: days, p_artist_id: user.id, p_limit: 10 }),
    supabase.rpc("my_song_listen_breakdown", { p_days: days }),
    supabase.rpc("artist_share_sources", { p_days: Math.min(days, 365) }),
  ]);
  type SourceRow = { source: string; visits: number; plays: number; valid_streams: number };
  const SOURCE_LABELS: Record<string, string> = {
    tiktok: "TikTok",
    instagram: "Instagram",
    whatsapp: "WhatsApp",
    facebook: "Facebook",
    other: t("Lòt kote"),
    direct: t("Lyen san platfòm"),
  };
  const sources = ((sourceRes.data ?? []) as SourceRow[])
    .map((r) => ({ source: r.source, visits: Number(r.visits), plays: Number(r.plays), streams: Number(r.valid_streams) }))
    .filter((r) => r.visits + r.plays > 0)
    .sort((a, b) => b.visits + b.plays - (a.visits + a.plays));
  const maxSource = Math.max(1, ...sources.map((r) => Math.max(r.visits, r.plays)));
  const listenRows = ((listenRes.data ?? []) as ListenRow[]).map((r) => ({
    ...r,
    listens: Number(r.listens),
    streams: Number(r.streams),
    visitors: Number(r.visitors),
    visitors_30s: Number(r.visitors_30s),
    short: Number(r.short),
    own: Number(r.own),
    rest: Number(r.daily_limit) + Number(r.review) + Number(r.other),
    listened_seconds: Number(r.listened_seconds),
    avg_seconds: Number(r.avg_seconds),
  }));
  const totalSeconds = listenRows.reduce((sum, r) => sum + r.listened_seconds, 0);
  const n = (v: number) => v.toLocaleString("fr-HT");

  const daily = summarizeDaily(dailyRes.data);
  const topSongs = (topRes.data ?? []) as TopSongRow[];
  const best = daily.points.reduce((a, b) => (b.realPlays > a.realPlays ? b : a), daily.points[0]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <DashboardTabs />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-white">{t("Estatistik avanse")}</h1>
          <p className="mt-1 text-zinc-400">Kijan mizik ou ap mache nan dènye {days} jou yo.</p>
        </div>
        <RangeFilter basePath="/dashboard/estatistik" current={days} />
      </div>

      <section className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Metric icon="▶" label={t("Ekout reyèl")} value={daily.realPlays.toLocaleString("fr-HT")} hint={t("1 pa moun (kont oswa vizitè), pa mizik")} />
        <Metric icon="👆" label={t("Kòmansman")} value={daily.starts.toLocaleString("fr-HT")} hint={t("Fwa moun peze")} />
        <Metric
          icon="✅"
          label={t("Pousantaj reyèl")}
          value={daily.realRate === null ? "—" : `${daily.realRate}%`}
          hint={t("Moun ki rete koute apre 5 segonn")}
        />
        <Metric
          icon="🔥"
          label={t("Pi bon jou")}
          value={best && best.realPlays > 0 ? best.realPlays.toLocaleString("fr-HT") : "—"}
          hint={
            best && best.realPlays > 0
              ? new Date(`${best.day}T12:00:00`).toLocaleDateString("fr-HT", { weekday: "long", day: "numeric", month: "long" })
              : t("Poko gen ekout")
          }
        />
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-bold text-white">{t("Ekout reyèl chak jou")}</h2>
        <p className="mt-0.5 text-sm text-zinc-500">{t("Pase sourit la sou yon jou pou w wè detay.")}</p>
        <div className="mt-6">
          <DailyChart data={daily.points} />
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-bold text-white">{t("Mizik ou ki pi mache")}</h2>
        <p className="mt-0.5 text-sm text-zinc-500">{t("Dapre ekout reyèl, dènye {n} jou", { n: days })}</p>
        <div className="mt-6">
          <RankList
            unit={t("ekout")}
            empty={t("Poko gen ekout nan peryòd sa a. Pataje mizik ou pou fanatik ou yo ka koute l!")}
            items={topSongs.map((s) => {
              const rate = Number(s.starts) > 0 ? Math.round((Number(s.real_plays) / Number(s.starts)) * 100) : 0;
              return {
                key: s.song_id,
                href: `/chante/${s.song_id}`,
                title: s.title,
                value: Number(s.real_plays),
                secondary: t("{n} kòmansman · {rate}% reyèl", { n: Number(s.starts).toLocaleString("fr-HT"), rate }),
              };
            })}
          />
        </div>
      </section>

      {!listenRes.error && (
        <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-white">{t("Chak chante: ekout, stream ak tan")}</h2>
              <p className="mt-0.5 text-sm text-zinc-500">{t("Kote chak ekout ale, dènye {n} jou", { n: days })}</p>
            </div>
            <p className="text-sm text-zinc-400">
              {t("Tan moun koute mizik ou")}: <span className="font-bold text-white">{longTime(totalSeconds)}</span>
            </p>
          </div>

          {listenRows.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">{t("Ou poko gen chante.")}</p>
          ) : (
            <div className="-mx-2 mt-5 overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="border-b border-zinc-800 text-left text-xs text-zinc-500">
                    <th className="px-2 py-2 font-medium">{t("Chante")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Ekout")}</th>
                    <th className="px-2 py-2 text-right font-medium text-citron-400">{t("Stream")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Vizitè")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Mwens 30 s")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Ou menm")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Lòt")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Tan an tout")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Mwayèn")}</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {listenRows.map((r) => (
                    <tr key={r.song_id} className="border-b border-zinc-800/60 last:border-0">
                      <td className="max-w-[220px] truncate px-2 py-2.5">
                        <a href={`/chante/${r.song_id}`} className="font-medium text-white hover:underline">{r.title}</a>
                      </td>
                      <td className="px-2 py-2.5 text-right text-white">{n(r.listens)}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-citron-400">{n(r.streams)}</td>
                      <td className="px-2 py-2.5 text-right text-zinc-300">
                        {n(r.visitors)}
                        {r.visitors_30s > 0 && (
                          <span className="block text-[11px] text-zinc-500">{t("{n} rive 30 s", { n: n(r.visitors_30s) })}</span>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-right text-zinc-300">{n(r.short)}</td>
                      <td className="px-2 py-2.5 text-right text-zinc-500">{n(r.own)}</td>
                      <td className="px-2 py-2.5 text-right text-zinc-500">{n(r.rest)}</td>
                      <td className="px-2 py-2.5 text-right text-zinc-300">{longTime(r.listened_seconds)}</td>
                      <td className="px-2 py-2.5 text-right text-zinc-300">{r.avg_seconds > 0 ? clock(r.avg_seconds) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <ul className="mt-4 space-y-1 text-xs text-zinc-500">
            <li>{t("Ekout: chak fwa yon moun lanse chante a, konekte oswa non.")}</li>
            <li>{t("Stream: yon moun konekte ki koute omwen 30 segonn. Se sèl yo ki ka rapòte w lajan.")}</li>
            <li>{t("Vizitè: moun ki pa konekte. Menm si yo rive 30 s, yo pa peye: envite fanatik ou yo konekte.")}</li>
            <li>{t("Lòt: plis pase 5 stream pa moun pa jou, an verifikasyon, oswa imèl pa konfime.")}</li>
            <li>{t("Tan an mezire depi sistèm peman an te kòmanse: ansyen ekout yo pa gen tan.")}</li>
          </ul>
        </section>
      )}

      {!sourceRes.error && (
        <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
          <h2 className="text-lg font-bold text-white">{t("Kote moun k ap koute w yo soti")}</h2>
          <p className="mt-0.5 text-sm text-zinc-500">
            {t("Moun ki klike sou lyen ou pataje yo (bouton Pataje nan lis chante ou yo), dènye {n} jou", { n: Math.min(days, 365) })}
          </p>

          {sources.length === 0 ? (
            <p className="mt-5 rounded-xl bg-zinc-800/40 p-4 text-sm text-zinc-400">
              {t("Poko gen moun ki vini pa lyen ou yo. Klike sou Pataje bò kote yon chante, kopye lyen TikTok, Instagram oswa WhatsApp la, epi mete l nan pòs ou yo.")}
            </p>
          ) : (
            <div className="mt-5 space-y-4">
              {sources.map((r) => (
                <div key={r.source}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="font-semibold text-white">{SOURCE_LABELS[r.source] ?? r.source}</span>
                    <span className="tabular-nums text-zinc-400">
                      {t("{v} vizit · {p} ekout · {s} stream", { v: n(r.visits), p: n(r.plays), s: n(r.streams) })}
                    </span>
                  </div>
                  <div className="mt-1.5 space-y-1" aria-hidden="true">
                    <div className="h-2 rounded-full bg-zinc-600" style={{ width: `${Math.max(2, (r.visits / maxSource) * 100)}%` }} />
                    <div className="h-2 rounded-full bg-citron-400" style={{ width: `${Math.max(2, (r.plays / maxSource) * 100)}%` }} />
                  </div>
                </div>
              ))}
              <div className="flex gap-4 pt-1 text-xs text-zinc-500">
                <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-zinc-600" />{t("Vizit")}</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-4 rounded-full bg-citron-400" />{t("Ekout")}</span>
              </div>
            </div>
          )}
        </section>
      )}

      {proAnalytics === true ? <AdvancedStats supabase={supabase} /> : <AdvancedStatsLocked />}

      <p className="mt-6 text-xs text-zinc-500">
        <Rich text={t("Yon <b>ekout reyèl</b> se lè yon moun ki konekte koute yon mizik omwen 5 segonn. Chak moun konte yon sèl fwa pa mizik, menm si l koute l plizyè fwa. Se sa ki konte nan total ekout ou.")} />{" "}
        {t("Estatistik pa jou yo kòmanse depi jou sistèm sa a te aktive: ekout ki te fèt anvan yo konte nan total la, men yo pa nan graf la.")}
      </p>
    </div>
  );
}
