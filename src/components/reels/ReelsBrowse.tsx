"use client";

import Link from "next/link";
import { useT } from "@/components/LangProvider";
import type { Reel } from "@/lib/reels";

// Paj Reels la anvan moun nan chwazi yon reel:
// - anlè: yon ti liy reels (dènye reel chak atis), moun nan glise l agoch/adwat pou l jwenn atis li
// - anba: tout reels yo an gwo kat
// Okenn videyo pa jwe isit la (sèlman imaj yo): sa ekonomize done moun yo ak Bunny.
// Lè moun nan klike sou yon reel, li louvri lektè a (/reels?r=…) epi li ka glise pou l wè lòt yo.
export function ReelsBrowse({ reels, canPost, query }: { reels: Reel[]; canPost: boolean; query?: { atis?: string; tag?: string } }) {
  const { t } = useT();

  const href = (r: Reel) => {
    const p = new URLSearchParams({ r: r.id });
    if (query?.atis) p.set("atis", query.atis);
    if (query?.tag) p.set("tag", query.tag);
    return `/reels?${p.toString()}`;
  };

  // Yon sèl reel pa atis nan ti liy anlè a (pi resan an)
  const seen = new Set<string>();
  const perArtist = reels.filter((r) => (seen.has(r.artistId) ? false : (seen.add(r.artistId), true)));

  const views = (n: number) => t("{n} vi", { n: n.toLocaleString("fr-HT") });

  return (
    <div className="mx-auto max-w-5xl px-4 pb-28 pt-6 md:pb-12">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-white">{query?.tag ? `#${query.tag}` : t("Reels")}</h1>
        {canPost && (
          <Link href="/reels/nouvo" className="btn-primary rounded-full px-4 py-2 text-sm">
            {t("Mete yon reel")}
          </Link>
        )}
      </div>

      {reels.length === 0 ? (
        <p className="mt-10 text-center text-zinc-400">{t("Poko gen reels.")}</p>
      ) : (
        <>
          {perArtist.length > 1 && !query?.atis && (
            <section className="mt-5" aria-label={t("Atis yo")}>
              <ul className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {perArtist.map((r) => (
                  <li key={r.id} className="w-20 shrink-0">
                    <Link href={href(r)} className="group block focus-visible:outline-none">
                      <span className="relative block aspect-[9/16] overflow-hidden rounded-xl bg-zinc-800 ring-2 ring-citron-400/70 transition group-hover:ring-citron-300 group-focus-visible:ring-white">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={r.poster} alt="" loading="lazy" className="h-full w-full object-cover" />
                      </span>
                      <span className="mt-1.5 block truncate text-center text-xs text-zinc-300">{r.artistName}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {reels.map((r) => (
              <li key={r.id}>
                <Link href={href(r)} className="group block rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-citron-400">
                  <span className="relative block aspect-[9/16] overflow-hidden rounded-xl bg-zinc-800">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={r.poster} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.02]" />
                    <span className="absolute inset-x-0 bottom-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.8),transparent)] px-2.5 pb-2 pt-10">
                      <span className="block truncate text-sm font-semibold text-white">{r.title}</span>
                      <span className="block truncate text-xs text-zinc-300">{r.artistName}</span>
                      <span className="block text-[11px] text-zinc-400">{views(r.viewCount)}</span>
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
