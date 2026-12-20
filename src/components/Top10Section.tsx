"use client";

import Link from "next/link";
import { usePlayer } from "@/components/player/PlayerProvider";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { formatPlays } from "@/lib/levels";
import type { Top10Entry } from "@/lib/top";
import { LineIcon } from "@/components/LineIcon";
import { SongMenu } from "@/components/SongMenu";
import { useT } from "@/components/LangProvider";

// Top 10 otomatik (#4 a #13), anba Top 3 admin nan
export function Top10Section({ entries }: { entries: Top10Entry[] }) {
  const { t } = useT();
  const { current, isPlaying, playTrack } = usePlayer();
  if (entries.length === 0) return null;
  const tracks = entries.map((e) => e.track);

  return (
    <section className="mx-auto max-w-6xl px-4 pb-6 pt-10">
      <h2 className="text-2xl font-bold tracking-tight text-white">{t("Top 10")}</h2>
      <p className="mt-1 text-sm text-zinc-400">{t("Plis ekout + stream")}</p>

      <ol className="mt-6 grid gap-x-6 sm:grid-cols-2">
        {entries.map((e) => {
          const isCurrent = current?.id === e.track.id;
          return (
            <li key={e.track.id} className="flex items-center gap-3 rounded-md px-2 py-2 transition hover:bg-zinc-900">
              <span className={`w-7 shrink-0 text-center text-base font-semibold tabular-nums ${isCurrent ? "text-citron-400" : "text-zinc-500"}`}>{e.rank}</span>
              <button
                type="button"
                onClick={() => playTrack(e.track, tracks)}
                className="group relative h-12 w-12 shrink-0 overflow-hidden rounded bg-zinc-800"
                aria-label={`${isCurrent && isPlaying ? t("Poz") : t("Jwe")} ${e.track.title}`}
              >
                {e.track.coverUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={e.track.coverUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center text-zinc-500"><LineIcon name="music" className="h-5 w-5" /></span>
                )}
                <span
                  className={`absolute inset-0 flex items-center justify-center bg-black/50 text-white transition ${
                    isCurrent ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  <LineIcon name={isCurrent && isPlaying ? "pause" : "play"} className="h-5 w-5 fill-current" />
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <Link href={`/chante/${e.track.id}`} className={`block truncate font-semibold hover:underline ${isCurrent ? "text-citron-400" : "text-white"}`}>
                  {e.track.title}
                </Link>
                <p className="truncate text-sm text-zinc-400">
                  <Link href={`/atis/${e.track.artistId}`} className="hover:text-white hover:underline">
                    {e.track.artistName}
                  </Link>
                  {e.track.artistVerified && <VerifiedBadge />}
                </p>
              </div>
              <p className="shrink-0 text-right text-xs tabular-nums text-zinc-400" title={`${e.plays.toLocaleString("fr-HT")} ekout + ${e.streams.toLocaleString("fr-HT")} stream`}>
                {formatPlays(e.total)}
              </p>
              <SongMenu song={{ id: e.track.id, title: e.track.title, artistId: e.track.artistId, artistName: e.track.artistName }} className="-mr-1 shrink-0" />
            </li>
          );
        })}
      </ol>
    </section>
  );
}
