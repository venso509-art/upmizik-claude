"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { LANGS, LANG_COOKIE, LANG_LABEL, type Lang } from "@/lib/i18n/core";
import { useT } from "@/components/LangProvider";

// Chwa lang nan footer a: Kreyòl | Français. Sit la sonje l pou 1 an.
export function LangSwitcher() {
  const { lang, t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();

  function choose(next: Lang) {
    if (next === lang) return;
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
    document.documentElement.lang = next;
    start(() => router.refresh());
  }

  return (
    <div className="flex items-center gap-1 text-xs" role="group" aria-label={t("Lang")}>
      <svg viewBox="0 0 24 24" className="mr-1 h-4 w-4 text-zinc-500" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </svg>
      {LANGS.map((l, i) => (
        <span key={l} className="flex items-center">
          {i > 0 && <span className="mx-1 text-zinc-700">|</span>}
          <button
            type="button"
            onClick={() => choose(l)}
            disabled={pending}
            aria-pressed={l === lang}
            className={`transition ${l === lang ? "font-semibold text-white" : "text-zinc-500 hover:text-white"} disabled:opacity-60`}
          >
            {LANG_LABEL[l]}
          </button>
        </span>
      ))}
    </div>
  );
}
