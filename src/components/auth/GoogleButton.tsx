"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/components/LangProvider";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
      <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z" />
      <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z" />
      <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z" />
      <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z" />
    </svg>
  );
}

// "Kontinye ak Google": Google mennen moun nan tounen sou /auth/callback, epi sou paj "next" la.
// Yon nouvo kont Google se yon kont koutè; si moun nan te chwazi yon plan atis, next = /vin-atis?plan=...
export function GoogleButton({ next = "/", label }: { next?: string; label?: string }) {
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function go() {
    setBusy(true);
    setError(undefined);
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`;
    const { error } = await createClient().auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (error) {
      setBusy(false);
      const m = error.message.toLowerCase();
      setError(
        m.includes("provider is not enabled") || m.includes("unsupported provider")
          ? t("Koneksyon ak Google poko aktive. Itilize imèl ou pou kounye a.")
          : t("Google pa reponn. Eseye ankò."),
      );
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={go}
        disabled={busy}
        className="flex w-full items-center justify-center gap-3 rounded-xl border border-zinc-700 bg-white px-4 py-3 text-sm font-semibold text-zinc-900 transition hover:bg-zinc-100 disabled:opacity-60"
      >
        <GoogleIcon />
        {busy ? t("Tann yon ti moman…") : (label ?? t("Kontinye ak Google"))}
      </button>
      {error && <p className="mt-2 text-center text-xs text-red-300">{error}</p>}
    </div>
  );
}

// Liy "oswa" ant bouton Google la ak fòm imèl la
export function OrDivider() {
  const { t } = useT();
  return (
    <div className="flex items-center gap-3 text-xs text-zinc-500" aria-hidden>
      <span className="h-px flex-1 bg-zinc-800" />
      {t("oswa ak imèl ou")}
      <span className="h-px flex-1 bg-zinc-800" />
    </div>
  );
}
