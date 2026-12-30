"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Portal } from "@/components/Portal";
import { useT } from "@/components/LangProvider";
import { WHATSAPP_CHANNEL_URL } from "@/lib/site";

// Ti kat ki envite vizitè yo antre nan chèn WhatsApp UpMizik la.
// - Parèt apre 20 segonn, yon fwa pa vizit.
// - Fèmen → li pa tounen anvan 7 jou. "Antre" → li pa janm tounen.
// - Li pa janm parèt an menm tan ak yon lòt fenèt (enstale app, Boost, notifikasyon, koneksyon):
//   tout lòt yo gen role="dialog", kidonk nou tann yo fèmen, epi nou kache si youn louvri.
const DISMISS_KEY = "upmizik-wa-channel-dismissed";
const JOINED_KEY = "upmizik-wa-channel-joined";
const SESSION_KEY = "upmizik-wa-channel-shown";
const DISMISS_DAYS = 7;
const SHOW_AFTER_MS = 20000;
const RETRY_MS = 3000;

const HIDDEN_ON = ["/admin", "/dashboard", "/konekte", "/enskri", "/reels", "/auth", "/efase-kont"];

function otherDialogOpen() {
  return document.querySelector('[role="dialog"]') !== null;
}

// Sou paj akèy la, seksyon "Swiv UpMizik sou WhatsApp" la ka deja vizib: pa repete l
function channelSectionVisible() {
  const el = document.getElementById("whatsapp");
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.top < window.innerHeight && r.bottom > 0;
}

export function WhatsAppChannelPrompt() {
  const { t } = useT();
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const hiddenHere = HIDDEN_ON.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  useEffect(() => {
    if (hiddenHere) {
      setVisible(false);
      return;
    }
    try {
      if (localStorage.getItem(JOINED_KEY)) return;
      const last = Number(localStorage.getItem(DISMISS_KEY) ?? 0);
      if (last && Date.now() - last < DISMISS_DAYS * 86400 * 1000) return;
      if (sessionStorage.getItem(SESSION_KEY)) return;
    } catch {}

    let timer: ReturnType<typeof setTimeout>;
    const tryShow = () => {
      if (otherDialogOpen() || channelSectionVisible()) {
        timer = setTimeout(tryShow, RETRY_MS);
        return;
      }
      setVisible(true);
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {}
    };
    timer = setTimeout(tryShow, SHOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [hiddenHere]);

  // Si yon lòt fenèt louvri pandan kat la vizib, nou kache l pou yo pa youn sou lòt
  useEffect(() => {
    if (!visible) return;
    const id = setInterval(() => {
      if (otherDialogOpen()) setVisible(false);
    }, 1000);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    window.addEventListener("keydown", onKey);
    return () => {
      clearInterval(id);
      window.removeEventListener("keydown", onKey);
    };
  }, [visible]);

  function dismiss() {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
  }

  function joined() {
    setVisible(false);
    try {
      localStorage.setItem(JOINED_KEY, "1");
    } catch {}
  }

  if (!visible || hiddenHere) return null;

  return (
    <Portal>
      <aside
        aria-label={t("Swiv UpMizik sou WhatsApp")}
        className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+9.5rem)] z-[60] mx-auto max-w-md md:inset-x-auto md:bottom-24 md:right-6 md:w-[24rem]"
      >
        <div className="flex items-start gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-4 shadow-2xl shadow-black/60">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-white">{t("Swiv UpMizik sou WhatsApp")}</p>
            <p className="mt-1 text-xs text-zinc-400">{t("Nouvo mizik, konkou ak nouvèl atis yo, dirèk sou telefòn ou.")}</p>
            <a
              href={WHATSAPP_CHANNEL_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={joined}
              className="btn-primary mt-3 inline-block rounded-full px-4 py-2 text-sm"
            >
              {t("Antre nan chèn nan")}
            </a>
          </div>
          <button
            type="button"
            onClick={dismiss}
            className="shrink-0 rounded-full p-1.5 text-zinc-500 hover:text-white focus-visible:text-white"
            aria-label={t("Fèmen")}
          >
            ✕
          </button>
        </div>
      </aside>
    </Portal>
  );
}
