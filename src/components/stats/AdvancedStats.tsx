import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getLang, getT } from "@/lib/i18n/server";
import { locale, tk } from "@/lib/i18n/core";
import { REGION_LABEL, regionOf } from "@/lib/regions";
import { LineIcon } from "@/components/LineIcon";

// ===== Avantaj Pro: estatistik avanse (migration 20270101000024_pro_advanced_stats.sql) =====

const DAYS = [tk("Dim"), tk("Len"), tk("Mad"), tk("Mèk"), tk("Jed"), tk("Van"), tk("Sam")];

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-zinc-900 p-6">
      <h3 className="text-lg font-bold text-white">{title}</h3>
      {subtitle && <p className="mt-0.5 text-sm text-zinc-500">{subtitle}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

// Atis ki pa Pro yo: yon apèsi bloke ki montre sa yo ta jwenn
export async function AdvancedStatsLocked() {
  const t = await getT();
  const items = [t("Ki jou ak ki lè fanatik ou yo koute plis"), t("Ayiti vs dyaspora: ki peyi y ap koute w"), t("Nouvo fanatik vs fanatik fidèl, ak 10 pi gwo fanatik ou yo"), t("Pwogrè chak chante semenn sa a")];
  return (
    <section className="mt-6 rounded-2xl border border-citron-400/40 bg-zinc-900 p-6">
      <div className="flex items-start gap-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-citron-400 text-zinc-950">
          <LineIcon name="trend" className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-lg font-bold text-white">{t("Estatistik avanse")}</h2>
          <ul className="mt-3 space-y-2 text-sm text-zinc-300">
            {items.map((i) => (
              <li key={i} className="flex gap-2">
                <LineIcon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-citron-400" />
                {i}
              </li>
            ))}
          </ul>
          <Link href="/plan" className="btn-primary mt-5 inline-block rounded-full px-5 py-2 text-sm">
            {t("Debloke Atis Pro")}
          </Link>
        </div>
      </div>
    </section>
  );
}

export async function AdvancedStats({ supabase }: { supabase: SupabaseClient }) {
  const t = await getT();
  const lang = await getLang();
  const nf = (n: number) => n.toLocaleString(locale(lang));

  const [hoursRes, tzRes, listenersRes, fansRes, weekRes] = await Promise.all([
    supabase.rpc("pro_stats_hours", { p_days: 90 }),
    supabase.rpc("pro_stats_timezones", { p_days: 90 }),
    supabase.rpc("pro_stats_listeners", { p_days: 30 }),
    supabase.rpc("pro_top_fans", { p_days: 90, p_limit: 10 }),
    supabase.rpc("pro_weekly_progress"),
  ]);
  if (hoursRes.error) {
    return <p className="mt-6 rounded-xl bg-zinc-900 p-4 text-sm text-zinc-400">{t("Estatistik avanse yo poko disponib.")}</p>;
  }

  // 1. Tablo jou × lè
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const r of (hoursRes.data ?? []) as { dow: number; hour: number; plays: number }[]) grid[r.dow][r.hour] = Number(r.plays);
  const max = Math.max(1, ...grid.flat());
  let best = { dow: 0, hour: 0, n: 0 };
  grid.forEach((row, d) => row.forEach((n, h) => n > best.n && (best = { dow: d, hour: h, n })));

  // 2. Zòn yo
  const regions = new Map<string, number>();
  let unknown = 0;
  for (const r of (tzRes.data ?? []) as { tz: string | null; plays: number }[]) {
    const reg = regionOf(r.tz);
    if (reg === "UNKNOWN") unknown += Number(r.plays);
    else regions.set(reg, (regions.get(reg) ?? 0) + Number(r.plays));
  }
  const known = Array.from(regions.values()).reduce((a, b) => a + b, 0);
  const regionRows = Array.from(regions.entries()).sort((a, b) => b[1] - a[1]);

  // 3. Moun yo
  const L = ((listenersRes.data ?? []) as { listeners: number; accounts: number; visitors: number; new_listeners: number; returning_listeners: number }[])[0];
  const fans = (fansRes.data ?? []) as { user_id: string; display_name: string; avatar_url: string | null; plays: number }[];

  // 4. Semenn nan
  const week = ((weekRes.data ?? []) as { song_id: string; title: string; this_week: number; last_week: number }[]).filter((w) => Number(w.this_week) + Number(w.last_week) > 0);
  const rising = [...week].sort((a, b) => Number(b.this_week) - Number(b.last_week) - (Number(a.this_week) - Number(a.last_week)))[0];

  return (
    <div className="mt-10">
      <h2 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-white">
        {t("Estatistik avanse")}
        <span className="rounded bg-citron-400 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950">PRO</span>
      </h2>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* ===== KIYÈS KI KOUTE W ===== */}
        <Card title={t("Kiyès ki koute w")} subtitle={t("30 dènye jou yo")}>
          <div className="grid grid-cols-2 gap-4">
            {[
              [t("Moun diferan"), L?.listeners],
              [t("Nouvo fanatik"), L?.new_listeners],
              [t("Fanatik fidèl"), L?.returning_listeners],
              [t("Gen kont / vizitè"), L ? `${nf(Number(L.accounts))} / ${nf(Number(L.visitors))}` : "—"],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl bg-zinc-950 p-4">
                <p className="text-xs text-zinc-400">{label}</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-white">{typeof value === "number" || typeof value === "string" ? (typeof value === "number" ? nf(Number(value)) : value) : nf(Number(value ?? 0))}</p>
              </div>
            ))}
          </div>
        </Card>

        {/* ===== AYITI VS DYASPORA ===== */}
        <Card title={t("Ayiti vs dyaspora")} subtitle={t("Dapre lè telefòn fanatik yo, 90 dènye jou yo")}>
          {known === 0 ? (
            <p className="text-sm text-zinc-400">{t("Chif yo ap parèt piti piti: nou fèk kòmanse anrejistre peyi ekout yo.")}</p>
          ) : (
            <ul className="space-y-3">
              {regionRows.map(([reg, n]) => {
                const pct = Math.round((n / known) * 100);
                return (
                  <li key={reg}>
                    <div className="flex justify-between text-sm">
                      <span className="text-zinc-200">{t(REGION_LABEL[reg])}</span>
                      <span className="tabular-nums text-zinc-400">
                        {pct}% · {nf(n)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-zinc-800">
                      <div className="h-full rounded-full bg-citron-400" style={{ width: `${Math.max(pct, 2)}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {unknown > 0 && <p className="mt-4 text-xs text-zinc-500">{t("{n} ekout pi ansyen pa gen peyi (anvan nou te kòmanse anrejistre l).", { n: nf(unknown) })}</p>}
        </Card>
      </div>

      {/* ===== LÈ YO KOUTE W ===== */}
      <div className="mt-6">
        <Card
          title={t("Lè yo koute w")}
          subtitle={best.n > 0 ? t("Pi bon moman: {day} vè {hour}h (lè Ayiti). Pibliye oswa fè live nan moman sa yo.", { day: t(DAYS[best.dow]), hour: best.hour }) : t("90 dènye jou yo, lè Ayiti")}
        >
          <div className="overflow-x-auto">
            <div className="grid min-w-[640px] grid-cols-[2.5rem_repeat(24,minmax(0,1fr))] gap-[3px] text-[10px] text-zinc-500">
              <span />
              {Array.from({ length: 24 }, (_, h) => (
                <span key={h} className="text-center">
                  {h % 3 === 0 ? h : ""}
                </span>
              ))}
              {grid.map((row, d) => (
                <div key={d} className="contents">
                  <span className="self-center">{t(DAYS[d])}</span>
                  {row.map((n, h) => (
                    <span
                      key={h}
                      title={`${t(DAYS[d])} ${h}h: ${nf(n)}`}
                      className="aspect-square rounded-[3px]"
                      style={{ background: n === 0 ? "rgb(var(--c-zinc-800))" : `rgba(255, 215, 0, ${0.15 + 0.85 * (n / max)})` }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* ===== PWOGRÈ CHAK SEMENN ===== */}
        <Card title={t("Pwogrè chak semenn")} subtitle={rising && Number(rising.this_week) > Number(rising.last_week) ? t("Chante k ap monte pi vit: « {title} »", { title: rising.title }) : t("7 dènye jou yo vs 7 jou anvan yo")}>
          {week.length === 0 ? (
            <p className="text-sm text-zinc-400">{t("Poko gen ekout nan 2 dènye semenn yo.")}</p>
          ) : (
            <ul className="divide-y divide-zinc-800">
              {week.slice(0, 10).map((w) => {
                const a = Number(w.this_week);
                const b = Number(w.last_week);
                const diff = b === 0 ? null : Math.round(((a - b) / b) * 100);
                return (
                  <li key={w.song_id} className="flex items-center gap-3 py-2.5 text-sm">
                    <Link href={`/chante/${w.song_id}`} className="min-w-0 flex-1 truncate text-zinc-200 hover:underline">
                      {w.title}
                    </Link>
                    <span className="tabular-nums text-zinc-400">
                      {nf(b)} → <span className="font-semibold text-white">{nf(a)}</span>
                    </span>
                    <span className={`w-16 text-right font-semibold tabular-nums ${diff === null ? "text-citron-400" : diff >= 0 ? "text-emerald-300" : "text-red-300"}`}>
                      {diff === null ? t("Nouvo") : `${diff >= 0 ? "+" : ""}${diff}%`}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* ===== 10 PI GWO FANATIK ===== */}
        <Card title={t("Pi gwo fanatik ou yo")} subtitle={t("Moun ki gen kont ki koute w plis, 90 dènye jou yo")}>
          {fans.length === 0 ? (
            <p className="text-sm text-zinc-400">{t("Poko gen fanatik ki gen kont.")}</p>
          ) : (
            <ol className="space-y-2.5">
              {fans.map((f, i) => (
                <li key={f.user_id} className="flex items-center gap-3 text-sm">
                  <span className="w-5 text-right tabular-nums text-zinc-500">{i + 1}</span>
                  <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-zinc-700">
                    {f.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={f.avatar_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full items-center justify-center text-xs font-semibold text-white">{f.display_name.charAt(0).toUpperCase()}</span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-zinc-200">{f.display_name}</span>
                  <span className="tabular-nums text-zinc-400">{t("{n} ekout", { n: nf(Number(f.plays)) })}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}
