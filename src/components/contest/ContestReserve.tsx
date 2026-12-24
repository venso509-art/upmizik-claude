"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useT } from "@/components/LangProvider";
import { cancelContestReservation, reserveContest } from "@/app/artist-contest/actions";

export type ReserveMode = "guest" | "listener" | "pendingArtist" | "artist";

type Props = {
  mode: ReserveMode;
  monthLabel: string; // "janvye 2027"
  songs: { id: string; title: string }[]; // approved artist's songs
  reserved: { songId: string | null; songTitle: string | null } | null;
  artistCount: number; // shown only from 10
};

// Reserve a place in the next contest (artists pick a song now, it enters
// automatically at launch) or get a reminder (everyone else).
export function ContestReserve({ mode, monthLabel, songs, reserved, artistCount }: Props) {
  const { t } = useT();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [song, setSong] = useState(reserved?.songId ?? songs[0]?.id ?? "");

  const run = (fn: () => Promise<{ error?: string }>, after?: () => void) => {
    setError(null);
    start(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      else after?.();
    });
  };

  const isArtist = mode === "artist";
  const title = isArtist ? t("Rezève plas ou pou {month}", { month: monthLabel }) : t("Pa rate lansman konkou a");
  const showPicker = isArtist && songs.length > 0 && (!reserved || !reserved.songId || editing);

  return (
    <section aria-labelledby="rezev" className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="rezev" className="font-semibold text-white">{title}</h2>
        {artistCount >= 10 && (
          <p className="text-sm text-zinc-400 tabular-nums">{t("{n} atis deja ap tann konkou a", { n: artistCount })}</p>
        )}
      </div>

      {/* Already reserved */}
      {reserved && !editing && (
        <div className="mt-3">
          <p className="flex items-start gap-2 text-sm text-zinc-200">
            <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#FFD700]" />
            <span>
              {isArtist && reserved.songTitle
                ? t("Plas ou rezève ak « {title} ». Chante a ap antre otomatikman jou konkou a lanse, a minwi (lè Ayiti).", { title: reserved.songTitle })
                : isArtist
                  ? t("N ap raple w. Chwazi yon chante pou l antre otomatikman jou konkou a lanse.")
                  : t("N ap voye yon notifikasyon ba ou 24 è anvan, epi lè konkou a lanse.")}
            </span>
          </p>
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {isArtist && reserved.songId && songs.length > 1 && (
              <button type="button" onClick={() => setEditing(true)} disabled={pending} className="font-semibold text-citron-300 underline-offset-4 hover:underline">
                {t("Chanje chante")}
              </button>
            )}
            <button
              type="button"
              onClick={() => run(cancelContestReservation)}
              disabled={pending}
              className="text-zinc-400 underline-offset-4 hover:text-white hover:underline disabled:opacity-50"
            >
              {t("Anile")}
            </button>
          </div>
        </div>
      )}

      {/* Not reserved yet (or changing the song) */}
      {(!reserved || editing || (showPicker && !reserved.songId)) && (
        <div className="mt-3">
          {mode === "guest" && (
            <>
              <p className="text-sm text-zinc-300">{t("Konekte pou rezève plas ou, oswa pou nou raple w lè konkou a lanse.")}</p>
              <Link href="/konekte" className="mt-3 inline-block rounded-full bg-[#FFD700] px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-[#ffe033]">
                {t("Konekte")}
              </Link>
            </>
          )}

          {(mode === "listener" || mode === "pendingArtist") && !reserved && (
            <>
              <p className="text-sm text-zinc-300">
                {mode === "pendingArtist"
                  ? t("Kont atis ou poko valide. Klike pou nou raple w lè konkou a lanse.")
                  : t("Klike pou nou voye yon notifikasyon ba ou 24 è anvan, epi lè konkou a lanse.")}
              </p>
              <button
                type="button"
                onClick={() => run(() => reserveContest(null))}
                disabled={pending}
                className="mt-3 rounded-full bg-[#FFD700] px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-[#ffe033] disabled:opacity-50"
              >
                {pending ? t("Ap voye…") : t("Raple m")}
              </button>
            </>
          )}

          {isArtist && songs.length === 0 && !reserved && (
            <>
              <p className="text-sm text-zinc-300">{t("Ou poko gen chante sou UpMizik. Pibliye youn, oswa klike pou nou raple w lè konkou a lanse.")}</p>
              <div className="mt-3 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => run(() => reserveContest(null))}
                  disabled={pending}
                  className="rounded-full bg-[#FFD700] px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-[#ffe033] disabled:opacity-50"
                >
                  {pending ? t("Ap voye…") : t("Raple m")}
                </button>
                <Link href="/upload" className="text-sm font-semibold text-citron-300 underline-offset-4 hover:underline">
                  {t("Pibliye yon chante")}
                </Link>
              </div>
            </>
          )}

          {showPicker && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (song) run(() => reserveContest(song), () => setEditing(false));
              }}
            >
              <p className="text-sm text-zinc-300">
                {t("Chwazi chante w ap antre avè l. Jou konkou a lanse, li antre otomatikman, epi ou resevwa yon notifikasyon. Ou ka chanje l jiska jou sa a.")}
              </p>
              <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
                <label htmlFor="rezev-chante" className="sr-only">{t("Chante")}</label>
                <select
                  id="rezev-chante"
                  value={song}
                  onChange={(e) => setSong(e.target.value)}
                  className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-base text-white outline-none focus:border-[#FFD700]"
                >
                  {songs.map((s) => (
                    <option key={s.id} value={s.id}>{s.title}</option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={pending || !song}
                  className="shrink-0 rounded-full bg-[#FFD700] px-5 py-2.5 text-sm font-semibold text-zinc-950 hover:bg-[#ffe033] disabled:opacity-50"
                >
                  {pending ? t("Ap voye…") : editing ? t("Sove chanjman an") : t("Rezève plas mwen")}
                </button>
                {editing && (
                  <button type="button" onClick={() => setEditing(false)} className="text-sm text-zinc-400 hover:text-white">
                    {t("Retounen")}
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
          {t(error)}
        </p>
      )}
    </section>
  );
}
