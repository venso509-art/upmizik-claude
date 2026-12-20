"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { claimProFreeBoost } from "@/app/boost/actions";
import { LineIcon } from "@/components/LineIcon";
import { useT } from "@/components/LangProvider";
import { locale, tk } from "@/lib/i18n/core";

type Song = { id: string; title: string };
export type FreeBoostStatus = { isPro: boolean; available: boolean; usedAt: string | null; nextAt: string };

// Avantaj Pro: 1 boost 24 è gratis chak mwa, li aktive touswit
export function ProFreeBoost({ songs, status }: { songs: Song[]; status: FreeBoostStatus }) {
  const { t, lang } = useT();
  const [target, setTarget] = useState<string>(songs[0]?.id ?? "profil");
  const [error, setError] = useState<string>();
  const [until, setUntil] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale(lang), { day: "numeric", month: "long" });
  const time = (iso: string) => new Date(iso).toLocaleString(locale(lang), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

  function claim() {
    const isProfile = target === "profil";
    const label = isProfile ? t("pwofil ou") : `« ${songs.find((s) => s.id === target)?.title ?? ""} »`;
    if (!confirm(t("Aktive boost gratis la sou {label} pou 24 è kounye a?", { label }))) return;
    setError(undefined);
    start(async () => {
      const res = await claimProFreeBoost(isProfile ? "profil" : "mizik", isProfile ? null : target);
      if (res.error) setError(res.error);
      else if (res.until) setUntil(res.until);
    });
  }

  return (
    <section className="rounded-2xl border border-citron-400/50 bg-zinc-900 p-5">
      <div className="flex items-start gap-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-citron-400 text-zinc-950">
          <LineIcon name="trend" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-white">{t("Boost gratis Pro")}</p>
          <p className="mt-0.5 text-sm text-zinc-400">{t("Chak mwa, atis Pro yo jwenn 1 boost 24 è gratis pou yon chante oswa pou pwofil yo.")}</p>

          {!status.isPro ? (
            <Link href="/plan" className="mt-3 inline-block rounded-full bg-citron-400 px-4 py-2 text-sm font-semibold text-zinc-950">
              {t("Debloke Atis Pro")}
            </Link>
          ) : until ? (
            <p className="mt-3 text-sm font-semibold text-emerald-300">{t("Boost la aktif jiska {date}.", { date: time(until) })}</p>
          ) : !status.available ? (
            <p className="mt-3 text-sm text-zinc-300">
              {t("Ou deja sèvi ak li mwa sa a ({date}). Pwochen an disponib {next}.", { date: day(status.usedAt!), next: day(status.nextAt) })}
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                disabled={pending}
                className="min-w-0 max-w-full flex-1 rounded-full border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm text-white focus:border-zinc-500 focus:outline-none"
                aria-label={t("Kisa pou w boost")}
              >
                {songs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
                <option value="profil">{t("Pwofil mwen")}</option>
              </select>
              <button type="button" onClick={claim} disabled={pending} className="btn-primary rounded-full px-5 py-2 text-sm disabled:opacity-60">
                {pending ? t("Yon moman…") : t("Aktive 24 è")}
              </button>
            </div>
          )}
          {error && <p className="mt-2 text-sm text-red-300">{t(error)}</p>}
        </div>
      </div>
    </section>
  );
}

// Mesaj erè baz done a (claim_pro_free_boost): tradui ak t(error) anlè a
export const FREE_BOOST_DB_MESSAGES = [
  tk("Boost gratis la se pou atis Pro yo sèlman"),
  tk("Chwazi yon chante oswa pwofil ou"),
  tk("Ou deja sèvi ak boost gratis mwa sa a. Pwochen an disponib premye jou mwa pwochen."),
  tk("Chante sa a pa egziste oswa se pa pa w"),
];
