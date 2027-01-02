import Link from "next/link";
import { DonateButton } from "@/components/donate/DonateButton";
import { ShareLinkButton } from "@/components/donate/ShareLinkButton";
import { LineIcon } from "@/components/LineIcon";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { CoverImage } from "@/components/CoverImage";
import { displayTitle } from "@/lib/displayTitle";
import { ContestCoverPlay } from "@/components/contest/ContestCoverPlay";
import type { Track } from "@/components/player/PlayerProvider";

// ===== Kat "pochèt vinil" Artist Contest la =====
// Kouvèti a se pochèt la; disk la soti sou kote dwat la (etikèt sitwon). 3 bouton sèlman: Pataje · Sipòte · Kòmante.

export type ContestCardData = {
  entryId: string;
  artistId: string;
  artistName: string;
  verified: boolean;
  songId: string | null;
  songTitle: string | null;
  coverUrl: string | null;
  totalUsd: number;
};

type Labels = { share: string; support: string; comment: string; unavailable: string; shareTitle: string };

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

// Disk vinil: siyon fen + etikèt sitwon nan mitan
const DISC_STYLE: React.CSSProperties = {
  background:
    "radial-gradient(circle, #FFD700 0 15%, #0d0d0d 15% 17%, transparent 17%), repeating-radial-gradient(circle, #0d0d0d 0 1.5px, #262626 1.5px 3px)",
};

export function ContestCard({
  c,
  rank,
  focus = false,
  labels,
  track = null,
  queue = [],
}: {
  c: ContestCardData;
  rank: number;
  focus?: boolean;
  labels: Labels;
  track?: Track | null;
  queue?: Track[];
}) {
  const action =
    "flex flex-1 items-center justify-center gap-1.5 py-3 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-citron-400";

  return (
    <article className={`flex flex-col ${focus ? "rounded-lg ring-1 ring-citron-400/60 ring-offset-8 ring-offset-black" : ""}`}>
      {/* Pochèt + disk */}
      <div className="relative w-[82%]">
        <span className="absolute inset-y-[3%] left-[24%] aspect-square rounded-full shadow-[inset_0_0_0_1px_#3f3f46]" style={DISC_STYLE} aria-hidden />
        <div className="relative aspect-square overflow-hidden rounded-[3px] bg-zinc-800 shadow-[8px_0_24px_rgba(0,0,0,0.65)]">
          <ContestCoverPlay track={track} queue={queue}>
            <CoverImage coverUrl={c.coverUrl} title={c.songTitle ?? c.artistName} />
          </ContestCoverPlay>
        </div>
      </div>

      {/* Tit, atis, montan */}
      <div className="mt-4 flex items-baseline gap-2">
        <span className="text-sm font-semibold text-zinc-500 tabular-nums">{rank}.</span>
        <div className="min-w-0 flex-1">
          {c.songId ? (
            <Link href={`/chante/${c.songId}`} className="block truncate text-lg font-bold leading-snug text-white hover:underline">
              {displayTitle(c.songTitle)}
            </Link>
          ) : (
            <p className="truncate text-lg font-bold leading-snug text-zinc-500">{labels.unavailable}</p>
          )}
          <Link href={`/atis/${c.artistId}`} className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-sm text-zinc-400 hover:text-white">
            <span className="truncate">{c.artistName}</span>
            {c.verified && <VerifiedBadge className="!ml-0 shrink-0" />}
          </Link>
        </div>
      </div>
      <div className="mt-3 pl-6">
        <div className="relative h-[3px] rounded-full bg-zinc-800" aria-hidden>
          <div className="h-full rounded-full bg-citron-400" style={{ width: `${Math.min(100, c.totalUsd)}%` }} />
          <span className="absolute left-1/2 top-1/2 h-2.5 w-px -translate-y-1/2 bg-zinc-500" />
        </div>
        <p className="mt-1.5 text-sm text-zinc-400 tabular-nums">
          <span className="font-semibold text-white">{usd(c.totalUsd)}</span> / $100
        </p>
      </div>

      {/* 3 bouton yo */}
      <div className="mt-3 flex divide-x divide-zinc-800 border-t border-zinc-800">
        <ShareLinkButton
          path={`/artist-contest?atis=${c.artistId}`}
          label={labels.share}
          title={labels.shareTitle}
          className={`${action} text-zinc-300 hover:text-white`}
        />
        {c.songId ? (
          <DonateButton
            artistId={c.artistId}
            artistName={c.artistName}
            songId={c.songId}
            songTitle={c.songTitle}
            contestEntryId={c.entryId}
            defaultOpen={focus}
            label={labels.support}
            className={`${action} font-semibold text-citron-300 hover:text-citron-200`}
          />
        ) : (
          <span className={`${action} text-zinc-600`}>{labels.support}</span>
        )}
        {c.songId ? (
          <Link href={`/chante/${c.songId}#komante`} className={`${action} text-zinc-300 hover:text-white`}>
            <LineIcon name="comment" className="h-4 w-4 shrink-0" />
            {labels.comment}
          </Link>
        ) : (
          <span className={`${action} text-zinc-600`}>{labels.comment}</span>
        )}
      </div>
    </article>
  );
}
