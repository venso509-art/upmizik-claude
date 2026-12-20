"use client";

import { FeaturingLinks } from "@/components/FeaturingLinks";
import Link from "next/link";
import { usePlayer, type Track } from "@/components/player/PlayerProvider";
import { SongActions } from "@/components/SongActions";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { BoostBadge } from "@/components/boost/BoostBadge";
import type { SongExtras } from "@/lib/songs";
import { formatPlays } from "@/lib/levels";
import { LineIcon } from "@/components/LineIcon";
import { useT } from "@/components/LangProvider";

export function SongCard({
  song,
  queue,
  extras,
  currentUserId,
}: {
  song: Track;
  queue: Track[];
  extras: SongExtras;
  currentUserId: string | null;
}) {
  const { t } = useT();
  const { current, isPlaying, playTrack } = usePlayer();
  const isCurrent = current?.id === song.id;

  return (
    <div
      className={`group rounded-lg p-3 transition ${isCurrent ? "bg-zinc-800" : "bg-zinc-900 hover:bg-zinc-800"} ${
        song.boosted ? "ring-1 ring-orange-400/50 shadow-[0_0_24px_-6px_rgba(249,115,22,0.45)]" : ""
      }`}
    >
      <button
        type="button"
        onClick={() => playTrack(song, queue)}
        className="block w-full text-left"
        aria-label={`${isCurrent && isPlaying ? t("Poz") : t("Jwe")} ${song.title}`}
      >
        <div className="relative aspect-square overflow-hidden rounded-md bg-zinc-800 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
          {song.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={song.coverUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-zinc-500"><LineIcon name="music" className="h-10 w-10" /></div>
          )}
          {/* 🔥 Mizik boosted (atis la peye pou l parèt an premye) */}
          {song.boosted && <BoostBadge className="absolute right-2 top-2" />}
          {/* Kantite ekout: pou tout moun wè evolisyon chante a */}
          {typeof song.playCount === "number" && (
            <span
              className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-zinc-950/80 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white"
              title={t("{n} ekout", { n: song.playCount.toLocaleString("fr-HT") })}
            >
              <svg viewBox="0 0 24 24" className="h-3 w-3 text-zinc-300" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden>
                <path d="M3 14v-2a9 9 0 0 1 18 0v2" strokeLinecap="round" />
                <rect x="3" y="14" width="4" height="7" rx="1.5" fill="currentColor" />
                <rect x="17" y="14" width="4" height="7" rx="1.5" fill="currentColor" />
              </svg>
              {formatPlays(song.playCount)}
            </span>
          )}
          <span
            className={`absolute bottom-2 right-2 flex h-11 w-11 items-center justify-center rounded-full bg-citron-400 text-zinc-950 shadow-[0_8px_8px_rgba(0,0,0,0.3)] transition ${
              isCurrent ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100"
            }`}
          >
            {isCurrent && isPlaying ? (
              <span className="flex h-4 items-end gap-0.5" aria-hidden>
                {["0s", "0.3s", "0.6s"].map((d) => (
                  <span key={d} className="h-full w-1 origin-bottom animate-equalizer rounded-full bg-zinc-950" style={{ animationDelay: d }} />
                ))}
              </span>
            ) : (
              <LineIcon name="play" className="ml-0.5 h-5 w-5 fill-current" />
            )}
          </span>
        </div>
      </button>
      <h3 className={`mt-3 truncate font-semibold ${isCurrent ? "text-citron-400" : "text-white"}`}>
        <Link href={`/chante/${song.id}`} className="hover:underline">
          {song.title}
        </Link>
      </h3>
      <p className="truncate text-sm text-zinc-400">
        <Link href={`/atis/${song.artistId}`} className="hover:text-white hover:underline">
          {song.artistName}
          {song.artistVerified && <VerifiedBadge />}
        </Link>
        <FeaturingLinks artists={extras?.featuring} />

      </p>
      <div className="-mx-2 mt-2">
        <SongActions songId={song.id} title={song.title} artistId={song.artistId} artistName={song.artistName} extras={extras} currentUserId={currentUserId} track={song} />
      </div>
    </div>
  );
}
