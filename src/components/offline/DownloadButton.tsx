"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { Track } from "@/components/player/PlayerProvider";
import { OFFLINE_EVENT, isSavedOffline, removeOffline, saveOffline } from "@/lib/offline";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/components/LangProvider";
import { LineIcon } from "@/components/LineIcon";

type State = "unknown" | "idle" | "saving" | "saved";

export function DownloadButton({
  track,
  currentUserId,
  className,
  showLabel = false,
}: {
  track: Track;
  currentUserId: string | null;
  className: string;
  showLabel?: boolean;
}) {
  const { t } = useT();
  const router = useRouter();
  const [state, setState] = useState<State>("unknown");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const check = () => isSavedOffline(track.id).then((saved) => setState((s) => (s === "saving" ? s : saved ? "saved" : "idle")));
    check();
    window.addEventListener(OFFLINE_EVENT, check);
    return () => window.removeEventListener(OFFLINE_EVENT, check);
  }, [track.id]);

  async function onClick() {
    if (!currentUserId) return router.push("/konekte");
    if (state === "saving") return;

    if (state === "saved") {
      if (confirm(t("Retire « {title} » nan mizik offline ou yo?", { title: track.title }))) await removeOffline(track);
      return;
    }

    // Mizik an vant: fòk moun nan achte l anvan (erè = migration vant lan poko kouri → pa bloke)
    const { data: allowed, error: checkError } = await createClient().rpc("can_download", { p_song: track.id });
    if (!checkError && allowed === false) {
      if (confirm(t("« {title} » an vant. Achte l pou w ka sove l epi telechaje l. Ale wè pri a?", { title: track.title }))) router.push(`/chante/${track.id}`);
      return;
    }

    setState("saving");
    setProgress(0);
    try {
      await saveOffline(track, setProgress);
      setState("saved");
    } catch (err) {
      setState("idle");
      alert(err instanceof Error ? err.message : t("Telechajman an echwe. Eseye ankò."));
    }
  }

  if (state === "unknown") return null;

  const label = state === "saved" ? t("Offline") : state === "saving" ? `${Math.round(progress * 100)}%` : t("Sove offline");
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${className} ${state === "saved" ? "text-citron-400" : ""}`}
      aria-label={state === "saved" ? t("Retire nan mizik offline") : t("Sove pou koute san entènèt")}
      title={state === "saved" ? t("Sove offline ✓ (klike pou retire l)") : t("Sove pou koute san entènèt")}
    >
      {state === "saving" ? (
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
      ) : (
        <LineIcon name={state === "saved" ? "offlineDone" : "download"} className="h-4 w-4" />
      )}
      {(showLabel || state === "saving") && label}
    </button>
  );
}
