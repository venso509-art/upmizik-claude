"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/LangProvider";
import { tk } from "@/lib/i18n/core";

// Lè kamera a / mikwo a pa louvri: eksplike poukisa, ak etap egzak pou telefòn moun nan
// (app enstale a pa gen ba adrès ak 🔒, kidonk etap yo diferan)

type Platform = "android-app" | "android" | "ios-app" | "ios" | "desktop";

function platform(): Platform {
  if (typeof window === "undefined") return "desktop";
  const ua = navigator.userAgent;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  if (/android/i.test(ua)) return standalone ? "android-app" : "android";
  if (/iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return standalone ? "ios-app" : "ios";
  return "desktop";
}

export function cameraErrorKind(e: unknown): "denied" | "busy" | "missing" | "insecure" | "other" {
  const name = (e as { name?: string })?.name ?? "";
  if (typeof window !== "undefined" && !window.isSecureContext) return "insecure";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") return "denied";
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") return "busy";
  if (name === "NotFoundError" || name === "DevicesNotFoundError" || name === "OverconstrainedError") return "missing";
  return "other";
}

const STEPS: Record<Platform, string[]> = {
  "android-app": [
    tk("Kenbe ikòn app UpMizik la sou ekran akèy la, epi peze ⓘ (Enfòmasyon app)"),
    tk("Peze « Otorizasyon » (Permissions)"),
    tk("Mete « Kamera » ak « Mikwo » sou « Pèmèt pandan w ap itilize app la »"),
    tk("Si sa pa mache: Paramèt telefòn > Aplikasyon > Chrome > Otorizasyon > pèmèt Kamera ak Mikwo"),
    tk("Tounen nan app la epi peze « Eseye ankò »"),
  ],
  android: [
    tk("Peze ikòn kadna a (oswa paramèt yo) bò kote adrès sit la anlè a"),
    tk("Peze « Otorizasyon » oswa « Paramèt sit »"),
    tk("Mete « Kamera » ak « Mikwo » sou « Pèmèt »"),
    tk("Si sa pa mache: Paramèt telefòn > Aplikasyon > Chrome > Otorizasyon > pèmèt Kamera ak Mikwo"),
    tk("Peze « Eseye ankò »"),
  ],
  "ios-app": [
    tk("Ouvri « Réglages / Settings » iPhone nan"),
    tk("Desann jis nan « Safari », peze l"),
    tk("Nan « Caméra » ak « Micro », chwazi « Demander » oswa « Autoriser »"),
    tk("Fèmen app UpMizik la nèt epi louvri l ankò"),
    tk("Lè iPhone nan mande, peze « Autoriser »"),
  ],
  ios: [
    tk("Peze « aA » bò kote adrès la > « Réglages du site web »"),
    tk("Mete « Caméra » ak « Micro » sou « Autoriser »"),
    tk("Peze « Eseye ankò »"),
  ],
  desktop: [
    tk("Klike sou ikòn kadna a bò kote adrès sit la"),
    tk("Mete « Kamera » ak « Mikwo » sou « Pèmèt »"),
    tk("Rechaje paj la oswa klike « Eseye ankò »"),
  ],
};

type Perm = "granted" | "denied" | "prompt" | "unknown";

export function CameraHelp({ error, onRetry, onClose, compact }: { error: unknown; onRetry: () => void; onClose?: () => void; compact?: boolean }) {
  const { t } = useT();
  const [plat, setPlat] = useState<Platform>("desktop");
  const [perms, setPerms] = useState<{ cam: Perm; mic: Perm }>({ cam: "unknown", mic: "unknown" });
  useEffect(() => setPlat(platform()), []);
  const retryRef = useRef(onRetry);
  retryRef.current = onRetry;
  const wasOk = useRef(false);

  // Swiv otorizasyon yo: depi moun nan bay yo (nan paramèt telefòn nan), nou eseye ankò poukont nou
  useEffect(() => {
    let alive = true;
    const statuses: PermissionStatus[] = [];
    const read = () => {
      if (!alive) return;
      const [c, m] = statuses;
      const next = { cam: (c?.state ?? "unknown") as Perm, mic: (m?.state ?? "unknown") as Perm };
      setPerms(next);
      const nowOk = next.cam === "granted" && next.mic === "granted";
      if (nowOk && !wasOk.current) retryRef.current();
      wasOk.current = nowOk;
    };
    void (async () => {
      try {
        statuses.push(await navigator.permissions.query({ name: "camera" as PermissionName }));
        statuses.push(await navigator.permissions.query({ name: "microphone" as PermissionName }));
        statuses.forEach((st) => (st.onchange = read));
        read();
      } catch {
        // Safari/iPhone pa toujou di: nou kite moun nan peze « Eseye ankò »
      }
    })();
    // Lè moun nan tounen soti nan paramèt telefòn nan
    const onVisible = () => document.visibilityState === "visible" && read();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      statuses.forEach((st) => (st.onchange = null));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const allowed = perms.cam === "granted" && perms.mic === "granted";
  // Otorizasyon yo deja bon: pa montre etap paramèt yo (se yon lòt pwoblèm)
  const raw = cameraErrorKind(error);
  const kind = allowed && (raw === "denied" || raw === "other") ? "other" : raw;

  const title =
    kind === "other"
      ? allowed
        ? t("Kamera a pa louvri (otorizasyon yo bon)")
        : t("Kamera a oswa mikwo a pa louvri")
      : kind === "busy"
      ? t("Yon lòt app ap itilize kamera a")
      : kind === "missing"
        ? t("Nou pa jwenn kamera oswa mikwo")
        : kind === "insecure"
          ? t("Kamera a bezwen yon koneksyon sekirize (https)")
          : t("Bay UpMizik otorizasyon pou kamera ak mikwo");

  return (
    <div className={`relative w-full rounded-2xl bg-zinc-900/95 text-left ring-1 ring-white/10 ${compact ? "p-3" : "p-4"}`}>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white/80 transition hover:bg-white/20"
          aria-label={t("Fèmen")}
        >
          ✕
        </button>
      )}
      <p className={`flex items-center gap-2 font-bold text-white ${onClose ? "pr-9" : ""}`}>
        <span className="text-xl">📷</span> {title}
      </p>
      {kind === "other" && allowed ? (
        <p className="mt-2 text-sm text-zinc-300">{t("Fèmen lòt app ki ka ap itilize kamera a, epi peze « Eseye ankò ». Si sa pa mache, fèmen UpMizik nèt epi louvri l ankò.")}</p>
      ) : kind === "busy" ? (
        <p className="mt-2 text-sm text-zinc-300">{t("Fèmen WhatsApp, kamera telefòn nan oswa nenpòt lòt app ki ka ap itilize kamera a, epi eseye ankò.")}</p>
      ) : kind === "missing" ? (
        <p className="mt-2 text-sm text-zinc-300">{t("Verifye aparèy la gen yon kamera ak yon mikwo ki mache.")}</p>
      ) : (
        <>
          <p className="mt-1 text-xs text-zinc-400">{t("Pou fè live, telefòn nan dwe kite UpMizik itilize kamera a ak mikwo a. Swiv etap sa yo:")}</p>
          <ol className="mt-3 space-y-1.5 text-sm text-zinc-200">
            {STEPS[plat].map((s, i) => (
              <li key={i} className="flex gap-2">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-600 text-[11px] font-bold">{i + 1}</span>
                <span>{t(s)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      <button type="button" onClick={onRetry} className="mt-4 w-full rounded-full bg-red-600 px-4 py-2.5 text-sm font-bold text-white transition active:scale-95">
        {t("Eseye ankò / Aktive kamera a")}
      </button>
    </div>
  );
}
