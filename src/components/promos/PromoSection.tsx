"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { youtubeThumbnail } from "@/lib/youtube";
import { useT } from "@/components/LangProvider";

export type Promo = {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  artistVerified: boolean;
  videoUrl: string | null;
  imageUrl: string | null;
  youtubeId: string | null;
  youtubeUrl: string | null;
};

// Evènman pou yon sèl videyo gen son alafwa
const SOUND_EVENT = "upmizik:rpa-sound";

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M11 5 6 9H3v6h3l5 4V5Z" fill="currentColor" />
      {muted ? (
        <path d="m16 9 5 6m0-6-5 6" />
      ) : (
        <>
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.5 5.5a9 9 0 0 1 0 13" />
        </>
      )}
    </svg>
  );
}

// Videyo ki kòmanse SAN SON, epi ki jwe sèlman lè l vizib sou ekran an (pou ekonomize done mobil).
// Bouton 🔇/🔊 la pèmèt moun nan tande son an si l vle.
function PromoVideo({ id, src, title }: { id: string; src: string; title: string }) {
  const { t } = useT();
  const ref = useRef<HTMLVideoElement>(null);
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !reduce) video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.4 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  // Si yon lòt videyo mete son, sa a koupe pa l
  useEffect(() => {
    const onOther = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== id) setMuted(true);
    };
    window.addEventListener(SOUND_EVENT, onOther);
    return () => window.removeEventListener(SOUND_EVENT, onOther);
  }, [id]);

  useEffect(() => {
    if (ref.current) ref.current.muted = muted;
  }, [muted]);

  function toggleSound() {
    const video = ref.current;
    if (!video) return;
    const next = !muted;
    setMuted(next);
    if (!next) {
      window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail: id }));
      video.muted = false;
      video.play().catch(() => {});
    }
  }

  return (
    <>
      <video ref={ref} src={src} muted loop playsInline preload="metadata" aria-label={title} className="h-full w-full object-cover" />
      <button
        type="button"
        onClick={toggleSound}
        className={`absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full transition ${
          muted ? "bg-black/70 text-white" : "bg-citron-400 text-zinc-950"
        }`}
        aria-label={muted ? t("Mete son an") : t("Koupe son an")}
        aria-pressed={!muted}
        title={muted ? t("Peze pou tande son an") : t("Koupe son an")}
      >
        <SpeakerIcon muted={muted} />
      </button>

    </>
  );
}

export function PromoSection({ promos }: { promos: Promo[] }) {
  const { t } = useT();
  if (promos.length === 0) return null;
  return (
    <section className="mx-auto max-w-6xl px-4 pt-10">
      <h2 className="text-2xl font-bold tracking-tight text-white">{t("Atis pou dekouvri")}</h2>
      <p className="mt-1 text-sm text-zinc-400">{t("Chwa ekip UpMizik la")}</p>

      <ul className="mt-6 flex snap-x gap-4 overflow-x-auto pb-3 [scrollbar-width:none] lg:flex-wrap lg:justify-center lg:overflow-visible [&::-webkit-scrollbar]:hidden">
        {promos.map((p) => (
          <li key={p.id} className="w-60 shrink-0 snap-start sm:w-64 lg:w-[calc((100%-3rem)/4)]">
            <div className="group overflow-hidden rounded-lg bg-zinc-900 transition hover:bg-zinc-800">
              <div className="relative aspect-[9/12] bg-zinc-950">
                {p.videoUrl ? (
                  <PromoVideo id={p.id} src={p.videoUrl} title={p.title} />
                ) : p.imageUrl ? (
                  // Imaj yo (GIF yo anime poukont yo)
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.imageUrl} alt={p.title} loading="lazy" className="h-full w-full object-cover" />
                ) : p.youtubeId && p.youtubeUrl ? (
                  <a href={p.youtubeUrl} target="_blank" rel="noopener noreferrer" className="block h-full" aria-label={`Gade « ${p.title} » sou YouTube`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={youtubeThumbnail(p.youtubeId)} alt="" loading="lazy" className="h-full w-full object-cover" />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                      <span className="flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white"><svg viewBox="0 0 24 24" className="ml-0.5 h-5 w-5" fill="currentColor" aria-hidden><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z" /></svg></span>
                    </span>
                  </a>
                ) : null}
                <span className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/80 to-transparent" />
                <p className="pointer-events-none absolute inset-x-3 bottom-3 truncate text-sm font-semibold text-white">{p.title}</p>
              </div>
              <div className="flex items-center justify-between gap-2 p-3">
                <p className="min-w-0 truncate text-sm font-semibold text-white">
                  {p.artistName}
                  {p.artistVerified && <VerifiedBadge />}
                </p>
                <Link href={`/atis/${p.artistId}`} className="shrink-0 text-xs font-medium text-zinc-400 hover:text-white hover:underline">
                  {t("Wè paj li")}
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
