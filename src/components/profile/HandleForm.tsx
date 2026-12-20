"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setMyHandle } from "@/app/pwofil/handle-actions";
import { useT } from "@/components/LangProvider";
import { LineIcon } from "@/components/LineIcon";
import { tk } from "@/lib/i18n/core";

const PATTERN = /^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$/;

// Avantaj Pro: lyen pwofil pa w (upmizik.com/@non)
export function HandleForm({ current, pro }: { current: string | null; pro: boolean }) {
  const { t } = useT();
  const [value, setValue] = useState(current ?? "");
  const [saved, setSaved] = useState(current);
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const clean = value.trim().toLowerCase().replace(/^@/, "");
  const link = saved ? `upmizik.com/@${saved}` : null;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (clean && !PATTERN.test(clean)) return setError(tk("Lyen an dwe gen 3 a 30 karaktè: lèt, chif, pwen oswa _ (li pa ka kòmanse oswa fini ak pwen oswa _)"));
    setError(undefined);
    start(async () => {
      const res = await setMyHandle(clean || null);
      if (res.error) return setError(res.error);
      setSaved(res.handle ?? null);
    });
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(`https://${link}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  return (
    <section className="rounded-xl bg-zinc-900 p-4">
      <p className="font-semibold text-white">{t("Lyen pwofil ou")}</p>
      <p className="mt-0.5 text-sm text-zinc-400">{t("Yon lyen kout pou bio Instagram, TikTok ak WhatsApp ou.")}</p>

      {link && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-zinc-950 px-4 py-2 font-mono text-sm text-citron-400">{link}</span>
          <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-full bg-zinc-800 px-3 py-2 text-sm text-zinc-200 hover:bg-zinc-700">
            <LineIcon name={copied ? "check" : "link"} className="h-4 w-4" />
            {copied ? t("Kopye") : t("Kopye lyen an")}
          </button>
        </div>
      )}

      {pro ? (
        <form onSubmit={save} className="mt-3 flex flex-wrap items-center gap-2">
          <label className="flex min-w-0 flex-1 items-center rounded-full border border-zinc-700 bg-zinc-950 pl-4 focus-within:border-zinc-500">
            <span className="shrink-0 text-sm text-zinc-500">upmizik.com/@</span>
            <input
              value={value}
              onChange={(e) => setValue(e.target.value.toLowerCase().replace(/[^a-z0-9._@]/g, "").slice(0, 31))}
              placeholder={t("nonatisou")}
              aria-label={t("Lyen pwofil ou")}
              disabled={pending}
              className="min-w-0 flex-1 bg-transparent py-2 pr-4 text-base text-white outline-none placeholder:text-zinc-600"
            />
          </label>
          <button type="submit" disabled={pending || clean === (saved ?? "")} className="btn-primary rounded-full px-5 py-2 text-sm disabled:opacity-50">
            {pending ? t("Yon moman…") : t("Anrejistre")}
          </button>
        </form>
      ) : (
        <p className="mt-3 text-sm text-zinc-300">
          {saved ? t("Lyen ou an ap toujou mache. Pase Pro pou w ka chanje l.") : t("Chwazi lyen pa w lè w pase Atis Pro.")}{" "}
          <Link href="/plan" className="font-semibold text-citron-400 hover:underline">
            {t("Wè plan yo")}
          </Link>
        </p>
      )}
      {error && <p className="mt-2 text-sm text-red-300">{t(error)}</p>}
    </section>
  );
}

// Mesaj erè baz done a (set_my_handle)
export const HANDLE_DB_MESSAGES = [
  tk("Se atis yo sèlman ki ka gen yon lyen pwofil"),
  tk("Lyen pwofil la se yon avantaj Atis Pro"),
  tk("Non sa a rezève. Chwazi yon lòt."),
  tk("Yon lòt atis deja pran non sa a."),
  tk("Ou chanje lyen ou 3 fwa nan 30 jou. Eseye ankò pita."),
];
