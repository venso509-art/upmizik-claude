"use client";

import { useT } from "@/components/LangProvider";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LineIcon, type LineIconName } from "@/components/LineIcon";
import { DonateModal } from "@/components/donate/DonateModal";
import { recordShare, shareLink } from "@/lib/share";
import { songShareText } from "@/lib/shareMessages";

type Song = { id: string; title: string; artistId: string; artistName: string };

// Bouton ⋯ bò kote yon chante: Pataje, Voye kado, Wè chante a, Wè paj atis la
export function SongMenu({ song, className = "" }: { song: Song; className?: string }) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  const [donate, setDonate] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Fèmen meni an lè moun nan klike deyò oswa peze Esc
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function share() {
    const res = await shareLink(`/chante/${song.id}`, `${song.title} – ${song.artistName} | UpMizik`, songShareText(song.title, song.artistName));
    if (!res) return;
    if (res === "copied") {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
    void recordShare("song", song.id);
    setOpen(false);
  }

  const item = "flex w-full items-center gap-3 rounded px-3 py-2.5 text-left text-sm text-zinc-200 transition hover:bg-zinc-700 hover:text-white";
  const Row = ({ icon, label }: { icon: LineIconName; label: string }) => (
    <>
      <LineIcon name={icon} className="h-4 w-4 shrink-0 text-zinc-400" />
      {label}
    </>
  );

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex h-9 w-9 items-center justify-center rounded-full transition hover:bg-zinc-800 hover:text-white ${open ? "bg-zinc-800 text-white" : "text-zinc-400"}`}
        aria-label={t("Plis opsyon pou {title}", { title: song.title })}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <LineIcon name="more" className="h-5 w-5" />
      </button>

      {copied && <span className="absolute right-full top-1/2 mr-2 -translate-y-1/2 whitespace-nowrap rounded bg-zinc-800 px-2 py-1 text-xs text-white">{t("Lyen kopye")}</span>}

      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1 w-52 rounded-md bg-zinc-800 p-1 shadow-[0_16px_24px_rgba(0,0,0,0.5)]">
          <button type="button" role="menuitem" onClick={share} className={item}>
            <Row icon="share" label={t("Pataje")} />
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setDonate(true);
            }}
            className={item}
          >
            <Row icon="gift" label={t("Voye kado")} />
          </button>
          <Link href={`/chante/${song.id}`} role="menuitem" className={item} onClick={() => setOpen(false)}>
            <Row icon="music" label={t("Wè chante a")} />
          </Link>
          <Link href={`/chante/${song.id}#komante`} role="menuitem" className={item} onClick={() => setOpen(false)}>
            <Row icon="comment" label={t("Kòmante")} />
          </Link>
          <Link href={`/atis/${song.artistId}`} role="menuitem" className={item} onClick={() => setOpen(false)}>
            <Row icon="user" label={t("Wè paj atis la")} />
          </Link>
        </div>
      )}

      {donate && <DonateModal artistId={song.artistId} artistName={song.artistName} songId={song.id} songTitle={song.title} onClose={() => setDonate(false)} />}
    </div>
  );
}
