"use client";

import { tk } from "@/lib/i18n/core";
import { useT } from "@/components/LangProvider";
import { usePlayer, type Track } from "@/components/player/PlayerProvider";
import { PauseIcon, PlayIcon } from "@/components/player/PlayerIcons";
import { BuyButton } from "@/components/sales/BuyButton";
import { BasketIcon } from "@/components/sales/SaleIcons";
import { formatDuration } from "@/lib/songs";
import type { SaleInfo } from "@/lib/sales";
import { LineIcon } from "@/components/LineIcon";
import { SongMenu } from "@/components/SongMenu";

// Gwo bouton Jwe / Poz: yon wonn nwa ak vrè ikòn, nan yon pilil jòn
export function PlayAllButton({ tracks, label = tk("Jwe tout") }: { tracks: Track[]; label?: string }) {
  const { current, isPlaying, isLoading, playTrack, toggle } = usePlayer();
  const { t: tr } = useT();
  const thisList = tracks.some((t) => t.id === current?.id);
  const playingThisList = isPlaying && thisList;
  const text = tr(label.replace(/^▶\s*/, ""));

  return (
    <button
      type="button"
      onClick={() => (thisList ? toggle() : playTrack(tracks[0], tracks))}
      aria-label={playingThisList ? tr("Poz") : text}
      className="group inline-flex items-center gap-3 rounded-full bg-citron-400 py-1.5 pl-1.5 pr-6 font-bold text-zinc-950 transition duration-150 hover:scale-[1.03] hover:bg-citron-300 active:scale-95"
    >
      <span className="relative flex h-10 w-10 items-center justify-center rounded-full bg-zinc-950 text-citron-300">
        {thisList && isLoading ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-citron-300/40 border-t-citron-300" />
        ) : playingThisList ? (
          <PauseIcon className="h-4 w-4" />
        ) : (
          <PlayIcon className="ml-0.5 h-4 w-4" />
        )}
      </span>
      {playingThisList ? tr("Poz") : text}
    </button>
  );
}

export function TrackList({
  tracks,
  plays,
  sales,
  loggedIn = false,
}: {
  tracks: Track[];
  plays: Record<string, number>;
  sales?: Record<string, SaleInfo>; // chante an vant: bouton 🧺 akote yo
  loggedIn?: boolean;
}) {
  const { current, isPlaying, playTrack } = usePlayer();
  const { t: tr } = useT();

  return (
    <ol className="divide-y divide-zinc-800/60">
      {tracks.map((t, i) => {
        const isCurrent = current?.id === t.id;
        const sale = sales?.[t.id];
        return (
          <li key={t.id} className={`flex items-center gap-1 rounded-md pr-1 transition ${isCurrent ? "bg-zinc-800/80" : "hover:bg-zinc-900"}`}>
            <button
              type="button"
              onClick={() => playTrack(t, tracks)}
              className="group grid min-w-0 flex-1 grid-cols-[2rem_3rem_1fr_auto] items-center gap-3 rounded-lg px-2 py-2 text-left sm:grid-cols-[2rem_3rem_1fr_6rem_4rem]"
            >
              <span className="text-center text-sm tabular-nums text-zinc-500">
                {isCurrent && isPlaying ? (
                  <span className="inline-flex h-3 items-end gap-0.5" aria-hidden>
                    {["0s", "0.3s", "0.6s"].map((d) => (
                      <span key={d} className="h-full w-0.5 origin-bottom animate-equalizer bg-citron-400" style={{ animationDelay: d }} />
                    ))}
                  </span>
                ) : (
                  <>
                    <span className="group-hover:hidden">{i + 1}</span>
                    <PlayIcon className="mx-auto hidden h-4 w-4 text-white group-hover:block" />
                  </>
                )}
              </span>
              <span className="h-12 w-12 overflow-hidden rounded bg-zinc-800">
                {t.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t.coverUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center text-zinc-500"><LineIcon name="music" className="h-5 w-5" /></span>
                )}
              </span>
              <span className="min-w-0">
                <span className={`block truncate font-medium ${isCurrent ? "text-citron-400" : "text-white"}`}>{t.title}</span>
                <span className="block truncate text-xs text-zinc-500">
                  {t.genre}
                  {/* Sou telefòn kolòn ekout la kache: montre l isit la */}
                  <span className="sm:hidden">
                    {t.genre ? " · " : ""}
                    {tr("{n} ekout", { n: (plays[t.id] ?? 0).toLocaleString("fr-HT") })}
                  </span>
                </span>
              </span>
              <span className="hidden text-right text-sm tabular-nums text-zinc-500 sm:block">
                {tr("{n} ekout", { n: (plays[t.id] ?? 0).toLocaleString("fr-HT") })}
              </span>
              <span className="text-right text-sm tabular-nums text-zinc-500">{formatDuration(t.durationSeconds)}</span>
            </button>
            {sale?.mine ? (
              <span
                title={tr("Chante sa a an vant (se ou ki atis la)")}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#FFD700]/10 px-2.5 py-1.5 text-xs font-bold text-[#FFE34D] ring-1 ring-[#FFD700]/40"
              >
                <BasketIcon className="h-3.5 w-3.5" /> {sale.price.toLocaleString("fr-HT")}
                <span className="hidden font-medium text-[#FFE34D]/70 sm:inline">· {tr("an vant")}</span>
              </span>
            ) : sale && (
              <BuyButton kind="song" size="sm" id={t.id} price={sale.price} title={t.title} artistName={t.artistName} owned={sale.owned} loggedIn={loggedIn} />
            )}
            {/* ⋯ Pataje, voye kado, kòmante, wè chante a, wè atis la */}
            <SongMenu song={{ id: t.id, title: t.title, artistId: t.artistId, artistName: t.artistName }} className="shrink-0" />
          </li>
        );
      })}
    </ol>
  );
}
