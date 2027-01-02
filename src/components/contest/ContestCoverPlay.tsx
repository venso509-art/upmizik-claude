"use client";

import { usePlayer, type Track } from "@/components/player/PlayerProvider";
import { PauseIcon, PlayIcon } from "@/components/player/PlayerIcons";
import { useT } from "@/components/LangProvider";

// Tapping the contest cover plays the artist's contest song (the rest of the contest follows in the queue).
export function ContestCoverPlay({ track, queue, children }: { track: Track | null; queue: Track[]; children: React.ReactNode }) {
  const { t } = useT();
  const { current, isPlaying, playTrack, toggle } = usePlayer();
  if (!track) return <>{children}</>;

  const isCurrent = current?.id === track.id;
  const playing = isCurrent && isPlaying;

  return (
    <button
      type="button"
      onClick={() => (isCurrent ? toggle() : playTrack(track, queue))}
      aria-label={`${playing ? t("Poz") : t("Koute")}: ${track.title}`}
      aria-pressed={playing}
      className="group relative block h-full w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-citron-400"
    >
      {children}
      <span
        className={`absolute bottom-3 left-3 flex h-12 w-12 items-center justify-center rounded-full transition-colors ${
          playing ? "bg-citron-400 text-zinc-950" : "bg-black/70 text-white group-hover:bg-citron-400 group-hover:text-zinc-950"
        }`}
        aria-hidden
      >
        {playing ? <PauseIcon className="h-5 w-5" /> : <PlayIcon className="h-5 w-5 translate-x-px" />}
      </span>
    </button>
  );
}
