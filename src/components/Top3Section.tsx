"use client";

import Link from "next/link";
import { usePlayer } from "@/components/player/PlayerProvider";
import type { TopEntry } from "@/lib/top";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { SongActions } from "@/components/SongActions";
import type { SongExtras } from "@/lib/songs";
import { LineIcon } from "@/components/LineIcon";
import { useT } from "@/components/LangProvider";

// Koulè nimewo plas la: lò, ajan, bwonz (plen, san degrade)
const MEDALS: Record<number, { label: string; badge: string }> = {
  1: { label: "1ye", badge: "bg-[#E8B931] text-zinc-950" },
  2: { label: "2yèm", badge: "bg-[#C9CCD1] text-zinc-950" },
  3: { label: "3yèm", badge: "bg-[#C07A45] text-zinc-950" },
};

function PodiumCard({
  entry,
  queue,
  extras,
  currentUserId,
}: {
  entry: TopEntry;
  queue: TopEntry[];
  extras?: SongExtras;
  currentUserId: string | null;
}) {
  const { t } = useT();
  const { current, isPlaying, playTrack } = usePlayer();
  const { track, position, plays } = entry;
  const m = MEDALS[position];
  const isCurrent = current?.id === track.id;
  const first = position === 1;

  return (
    <article
      className={`group relative isolate rounded-xl bg-zinc-900 transition hover:bg-zinc-800 ${first ? "p-4 md:-mt-8 md:p-5" : "p-2.5 md:p-4"}`}
    >
      <span
        className={`absolute -left-2.5 -top-2.5 z-10 flex items-center justify-center rounded-full font-bold tabular-nums md:h-10 md:w-10 md:text-base ${m.badge} ${
          first ? "h-11 w-11 text-lg" : "h-8 w-8 text-sm"
        }`}
      >
        {position}
      </span>

      <button
        type="button"
        onClick={() => playTrack(track, queue.map((e) => e.track))}
        className="relative block aspect-square w-full overflow-hidden rounded-md bg-zinc-800 shadow-[0_8px_24px_rgba(0,0,0,0.5)]"
        aria-label={`${isCurrent && isPlaying ? t("Poz") : t("Jwe")} ${track.title}`}
      >
        {track.coverUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={track.coverUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full items-center justify-center text-zinc-500"><LineIcon name="music" className="h-12 w-12" /></span>
        )}
        <span
          className={`absolute bottom-2 right-2 flex items-center justify-center rounded-full bg-citron-400 text-zinc-950 shadow-[0_8px_8px_rgba(0,0,0,0.3)] transition md:bottom-3 md:right-3 md:h-12 md:w-12 ${
            first ? "h-12 w-12" : "h-10 w-10"
          } ${isCurrent ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100"}`}
        >
          <LineIcon name={isCurrent && isPlaying ? "pause" : "play"} className={`h-5 w-5 fill-current ${isCurrent && isPlaying ? "" : "ml-0.5"}`} />
        </span>
      </button>

      <div className={`min-w-0 md:mt-4 md:text-left ${first ? "mt-4 text-center" : "mt-3"}`}>
        <h3 className={`truncate font-bold ${first ? "text-2xl sm:text-3xl md:text-2xl" : "text-sm md:text-lg"} ${isCurrent ? "text-citron-400" : "text-white"}`}>
          <Link href={`/chante/${track.id}`} className="hover:underline">
            {track.title}
          </Link>
        </h3>
        <p className={`truncate text-zinc-400 md:text-sm ${first ? "text-sm sm:text-base" : "text-xs"}`}>
          <Link href={`/atis/${track.artistId}`} className="hover:text-white hover:underline">
            {track.artistName}
            {track.artistVerified && <VerifiedBadge />}
          </Link>

        </p>
        {extras ? (
          <div className="mt-3">
            <SongActions
              variant="podium"
              compact={!first}
              plays={plays}
              songId={track.id}
              title={track.title}
              artistId={track.artistId}
              artistName={track.artistName}
              extras={extras}
              currentUserId={currentUserId}
            />
          </div>
        ) : (
          <p className={`font-medium text-zinc-500 md:mt-2 md:text-xs ${first ? "mt-2 text-sm" : "mt-1 text-[11px]"}`}>{t("{n} ekout", { n: plays.toLocaleString("fr-HT") })}</p>
        )}
      </div>
    </article>
  );
}

export function Top3Section({
  entries,
  auto,
  extras,
  currentUserId = null,
}: {
  entries: TopEntry[];
  auto: boolean;
  extras?: Record<string, SongExtras>;
  currentUserId?: string | null;
}) {
  const { t } = useT();
  const { current, isPlaying, playTrack, toggle } = usePlayer();
  if (entries.length === 0) return null;

  const tracks = entries.map((e) => e.track);
  const playingTop = isPlaying && tracks.some((t) => t.id === current?.id);
  const sorted = [...entries].sort((a, b) => a.position - b.position);
  const rest = sorted.slice(1, 3);

  return (
    <section className="relative mx-auto max-w-6xl px-4 pb-6 pt-12">

      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">{t("Top 3")}</h2>
          <p className="mt-1 text-sm text-zinc-400">{auto ? t("Plis ekout sou UpMizik") : t("Chwa ekip UpMizik la")}</p>
        </div>
        <button
          type="button"
          onClick={() => (playingTop ? toggle() : playTrack(tracks[0], tracks))}
          className="btn-primary inline-flex items-center gap-2 rounded-full px-6 py-3"
        >
          <LineIcon name={playingTop ? "pause" : "play"} className="h-4 w-4 fill-current" />
          {playingTop ? t("Poz") : t("Jwe")}
        </button>
      </div>

      {/* TELEFÒN: #1 pou kont li anlè a, #2 ak #3 kot a kot anba l.
          ÒDINATÈ (md+): podyòm #2 · #1 · #3 sou yon sèl liy. */}
      <div className="relative mt-12 grid grid-cols-2 items-end gap-x-4 gap-y-8 md:grid-cols-3 md:gap-6">
        {sorted.map((e) => {
          const lone = e.position !== 1 && rest.length === 1; // pa gen #3: santre #2 sou telefòn
          const cls =
            e.position === 1
              ? "col-span-2 mx-auto w-full max-w-sm md:order-2 md:col-span-1 md:max-w-none"
              : `${e.position === 2 ? "md:order-1" : "md:order-3"} ${lone ? "col-span-2 mx-auto w-1/2 md:col-span-1 md:w-full" : ""}`;
          return (
            <div key={e.track.id} className={cls}>
              <PodiumCard entry={e} queue={entries} extras={extras?.[e.track.id]} currentUserId={currentUserId} />
            </div>
          );
        })}
      </div>
    </section>
  );
}
