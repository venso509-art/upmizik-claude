"use client";

import { useState, useTransition } from "react";
import { joinContest } from "@/app/dashboard/contest-actions";
import { shareLink } from "@/lib/share";
import { useT } from "@/components/LangProvider";
import { locale } from "@/lib/i18n/core";

// ===== Artist Contest nan dashboard atis la =====
// 3 eta: poko kòmanse (kont-a-rebou) · poko antre (chwazi chante) · antre (pwogrè $50 / $100 + pataje)

export type ContestStatus = {
  month: string; // premye jou mwa konkou a (YYYY-MM-DD)
  entryId: string | null;
  songId: string | null;
  verifiedUsd: number;
  pendingUsd: number;
  donations: number;
  lastMonthSong: string | null;
  lastTier: number | null;
  lastTotalUsd: number | null;
};

type Song = { id: string; title: string; coverUrl: string | null };

type Props = {
  artistId: string;
  artistName: string;
  startMonth: string; // premye mwa konkou a (YYYY-MM-DD)
  daysLeft: number; // jou ki rete nan mwa a (jodi a enkli)
  daysToStart: number; // jou ki rete anvan premye konkou a (0 = li kòmanse)
  status: ContestStatus | null;
  songs: Song[];
};

const GOAL_1 = 50;
const GOAL_2 = 100;
const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

function Cover({ url, size = "h-14 w-14" }: { url: string | null; size?: string }) {
  return (
    <span className={`block shrink-0 overflow-hidden rounded-lg bg-zinc-800 ${size}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" className="h-full w-full object-cover" />}
    </span>
  );
}

// Ba pwogrè a: 2 mak, $50 ak $100. Li plen nèt depi $100.
function Progress({ total }: { total: number }) {
  const { t } = useT();
  const pct = Math.min(100, (total / GOAL_2) * 100);
  const marks = [
    { at: GOAL_1, label: t("2 jou Boost") },
    { at: GOAL_2, label: t("90 % + 7 jou Boost") },
  ];
  return (
    <div className="mt-5">
      <div
        className="relative h-2 rounded-full bg-zinc-800"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={GOAL_2}
        aria-valuenow={Math.min(total, GOAL_2)}
        aria-label={t("Pwogrè Artist Contest")}
      >
        <div className="h-full rounded-full bg-citron-400 transition-[width] duration-700" style={{ width: `${pct}%` }} />
        {marks.map((m) => (
          <span
            key={m.at}
            className={`absolute top-1/2 h-4 w-0.5 -translate-y-1/2 rounded ${total >= m.at ? "bg-black/60" : "bg-zinc-600"}`}
            style={{ left: `calc(${(m.at / GOAL_2) * 100}% - 1px)` }}
            aria-hidden
          />
        ))}
      </div>
      <div className="relative mt-2 h-10 text-xs">
        {marks.map((m) => (
          <span
            key={m.at}
            className={`absolute top-0 ${m.at === GOAL_2 ? "right-0 text-right" : "-translate-x-1/2 text-center"} ${total >= m.at ? "text-citron-300" : "text-zinc-500"}`}
            style={m.at === GOAL_2 ? undefined : { left: `${(m.at / GOAL_2) * 100}%` }}
          >
            <span className="block font-semibold tabular-nums">{usd(m.at)}</span>
            <span className="block whitespace-nowrap">{m.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function ArtistContestCard(p: Props) {
  const { t, lang } = useT();
  const [pick, setPick] = useState<string>(() => p.songs.find((s) => s.id !== p.status?.lastMonthSong)?.id ?? "");
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const monthLabel = new Date(`${p.status?.month ?? p.startMonth}T12:00:00Z`).toLocaleDateString(locale(lang), { month: "long", year: "numeric" });
  const startLabel = new Date(`${p.startMonth}T12:00:00Z`).toLocaleDateString(locale(lang), { day: "numeric", month: "long", year: "numeric" });
  const s = p.status;
  const entrySong = s?.songId ? p.songs.find((x) => x.id === s.songId) : undefined;
  const total = s?.verifiedUsd ?? 0;

  function join() {
    if (!pick) return;
    setError(undefined);
    start(async () => {
      const res = await joinContest(pick);
      if (res.error) setError(res.error);
    });
  }

  async function share() {
    const text = t("Sipòte m nan Artist Contest UpMizik la! Chak don ede m rive nan objektif mwen an.");
    if ((await shareLink(`/artist-contest?atis=${p.artistId}`, `${p.artistName} · Artist Contest`, text)) === "copied") {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  // Rezilta mwa pase a (si atis la te patisipe)
  const last =
    s?.lastTier != null && s.lastTotalUsd != null ? (
      <p className="mt-4 border-t border-zinc-800 pt-4 text-sm text-zinc-400">
        {s.lastTier === 2
          ? t("Mwa pase: {total}. Ou te jwenn 90 % ak 7 jou Boost.", { total: usd(s.lastTotalUsd) })
          : s.lastTier === 1
            ? t("Mwa pase: {total}. Ou te jwenn 2 jou Boost.", { total: usd(s.lastTotalUsd) })
            : t("Mwa pase: {total}.", { total: usd(s.lastTotalUsd) })}
      </p>
    ) : null;

  return (
    <section id="konkou" aria-labelledby="konkou-tit" className="scroll-mt-24 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="konkou-tit" className="text-lg font-bold text-white">
          {t("Artist Contest")}
        </h2>
        <p className="text-sm text-zinc-500">
          {p.daysToStart > 0
            ? t("Ap kòmanse {date}", { date: startLabel })
            : p.daysLeft === 1
              ? t("{month}: dènye jou a jodi a", { month: monthLabel })
              : t("{month}: {n} jou ki rete", { month: monthLabel, n: p.daysLeft })}
        </p>
      </div>

      {p.daysToStart > 0 ? (
        /* ===== Poko kòmanse ===== */
        <div className="mt-3">
          <p className="max-w-prose text-sm text-zinc-400">
            {t("Chak mwa, antre ak yon chante epi mande fanatik ou yo sipòte w. Se don yo fè ak bouton konkou a ki konte.")}
          </p>
          <dl className="mt-4 grid gap-px overflow-hidden rounded-xl border border-zinc-800 bg-zinc-800 sm:grid-cols-3">
            {[
              [t("$5 rive $49"), t("85 % pou ou, jan sa ye nòmalman")],
              [t("$50 rive $99"), t("85 % + 2 jou Boost sou chante a")],
              [t("$100 oswa plis"), t("7 jou Boost + ou kenbe 90 % sou don konkou ou yo (olye 85 %)")],
            ].map(([k, v]) => (
              <div key={k} className="bg-zinc-900 p-4">
                <dt className="font-semibold text-white tabular-nums">{k}</dt>
                <dd className="mt-1 text-sm text-zinc-400">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-sm text-citron-300">
            {p.daysToStart === 1 ? t("Premye konkou a kòmanse demen.") : t("Premye konkou a kòmanse nan {n} jou.", { n: p.daysToStart })}
          </p>
        </div>
      ) : !s?.entryId || !entrySong ? (
        /* ===== Poko antre (oswa chante a pa disponib ankò) ===== */
        <div className="mt-3">
          <p className="max-w-prose text-sm text-zinc-400">
            {s?.entryId
              ? t("Chante konkou ou a pa disponib ankò. Chwazi yon lòt pou kontinye mwa sa a.")
              : t("Antre gratis ak yon chante. Chante a rete menm jan an pou tout mwa a. Rive $50 pou w jwenn 2 jou Boost, $100 pou w jwenn 90 % ak 7 jou Boost.")}
          </p>
          {p.songs.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-500">{t("Pibliye yon chante anvan pou w ka antre.")}</p>
          ) : (
            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="sr-only" htmlFor="konkou-chante">
                {t("Chante pou konkou a")}
              </label>
              <select
                id="konkou-chante"
                value={pick}
                onChange={(e) => setPick(e.target.value)}
                disabled={pending}
                className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2.5 text-sm text-white focus:border-citron-400 focus:outline-none"
              >
                {p.songs.map((x) => (
                  <option key={x.id} value={x.id} disabled={x.id === s?.lastMonthSong}>
                    {x.id === s?.lastMonthSong ? t("{title} (mwa pase)", { title: x.title }) : x.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={join}
                disabled={pending || !pick}
                className="rounded-lg bg-citron-400 px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-citron-300 disabled:opacity-60"
              >
                {pending ? t("Tann...") : t("Antre nan konkou a")}
              </button>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 text-sm text-red-400">
              {error}
            </p>
          )}
        </div>
      ) : (
        /* ===== Antre: pwogrè ===== */
        <div className="mt-4">
          <div className="flex items-center gap-3">
            <Cover url={entrySong.coverUrl} />
            <div className="min-w-0">
              <p className="truncate font-semibold text-white">{entrySong.title}</p>
              <p className="text-sm text-zinc-500">{t("Chante konkou ou mwa sa a")}</p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-4xl font-bold tracking-tight text-white tabular-nums">{usd(total)}</p>
              <p className="mt-1 text-sm text-zinc-500">
                {t("{n} don valide", { n: s.donations })}
                {s.pendingUsd > 0 && <span className="text-zinc-400"> · {t("{amount} ap tann validasyon", { amount: usd(s.pendingUsd) })}</span>}
              </p>
            </div>
            <button
              type="button"
              onClick={share}
              className="rounded-lg bg-citron-400 px-5 py-2.5 text-sm font-semibold text-black transition-colors hover:bg-citron-300"
            >
              {copied ? t("Lyen kopye") : t("Pataje lyen sipò a")}
            </button>
          </div>

          <Progress total={total} />

          <p className="text-sm text-zinc-400">
            {total >= GOAL_2
              ? t("Ou rive $100! Lè mwa a fini, ou ap jwenn 7 jou Boost, epi ou ap kenbe 90 % sou don konkou ou yo olye 85 %.")
              : total >= GOAL_1
                ? t("Ou rive $50! Ankò {amount} pou w rive $100.", { amount: usd(GOAL_2 - total) })
                : t("Ankò {amount} pou w rive $50.", { amount: usd(GOAL_1 - total) })}
          </p>
        </div>
      )}

      {last}
    </section>
  );
}
