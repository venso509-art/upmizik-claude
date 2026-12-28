"use client";

import Link from "next/link";
import localFont from "next/font/local";
import { useState } from "react";
import { shareLink } from "@/lib/share";
import { formatMicroUSD } from "@/lib/money";
import { PLAY_LEVELS, formatPlays, progressFor } from "@/lib/levels";
import { useT } from "@/components/LangProvider";

// ===== Tèt dashboard atis la ("Apèsi"): akèy, grafik 30 jou an fòm waveform, chif yo, balans, objektif =====
// Desen: yon sèl gwo eleman (waveform la an sitwon), tout rès la trankil (zinc + liy fen).

// Font salitasyon an (Bonjou / Bon apremidi / Bonswa): Playfair, menm fichye ak stati yo (lisans OFL)
const playfair = localFont({ src: "../../app/fonts/status/playfair.woff2", weight: "700", display: "swap" });

type Props = {
  artistId: string;
  name: string;
  avatarUrl: string | null;
  verified: boolean;
  pro: boolean;
  greeting: string;
  totalPlays: number;
  songs: number;
  comments: number;
  followers: number | null; // null = pa Pro (pa gen bouton Abone)
  availableMicro: number; // USD balance available to withdraw (ledger, micro-dollars)
  monthMicro: number; // this month's earnings, available once the month is over
  daily: { day: string; plays: number }[]; // 30 dènye jou yo
  memberCode: string | null;
  shareText: string;
};

const num = (n: number) => n.toLocaleString("fr-HT");
const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-HT", { day: "numeric", month: "short" });

const svg = (d: React.ReactNode, cls = "h-4 w-4") => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={cls} aria-hidden>
    {d}
  </svg>
);
const I = {
  plus: svg(<path d="M12 5v14M5 12h14" />, "h-5 w-5"),
  live: svg(
    <>
      <circle cx="12" cy="12" r="2.5" />
      <path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5" />
    </>,
  ),
  eye: svg(
    <>
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>,
  ),
  edit: svg(<path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />),
  heart: svg(<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />),
  check: svg(<path d="M5 12.5l4.5 4.5L19 7.5" />, "h-3 w-3"),
};

// Grafik 30 jou a: yon ba pa jou, ki louvri anlè ak anba liy mitan an tankou fòm son yon chante.
// Sourit oswa flèch klavye yo chwazi yon jou; san sa, se jodi a ki parèt.
function Waveform({ data }: { data: { day: string; plays: number }[] }) {
  const { t } = useT();
  const max = Math.max(1, ...data.map((d) => d.plays));
  const [sel, setSel] = useState<number | null>(null);
  const h = sel ?? data.length - 1;
  const pick = (el: HTMLElement, clientX: number) => {
    const r = el.getBoundingClientRect();
    setSel(Math.max(0, Math.min(data.length - 1, Math.floor(((clientX - r.left) / r.width) * data.length))));
  };

  return (
    <div>
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("Ekout chak jou, 30 dènye jou yo")}
        aria-valuemin={0}
        aria-valuemax={data.length - 1}
        aria-valuenow={h}
        aria-valuetext={`${shortDay(data[h].day)}: ${num(data[h].plays)} ${t("ekout")}`}
        className="relative flex h-36 cursor-crosshair items-center gap-[3px] rounded-md outline-none focus-visible:ring-2 focus-visible:ring-citron-400/70 sm:h-44 sm:gap-1.5"
        onPointerMove={(e) => pick(e.currentTarget, e.clientX)}
        onPointerDown={(e) => pick(e.currentTarget, e.clientX)}
        onPointerLeave={() => setSel(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setSel(Math.max(0, h - 1));
          else if (e.key === "ArrowRight") setSel(Math.min(data.length - 1, h + 1));
          else return;
          e.preventDefault();
        }}
      >
        <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-zinc-800" aria-hidden />
        {data.map((d, i) => {
          const pct = d.plays > 0 ? Math.max(6, (d.plays / max) * 100) : 0;
          return (
            <span key={d.day} className="relative flex h-full flex-1 items-center justify-center" aria-hidden>
              <span
                className={`block w-full max-w-[14px] origin-center rounded-full motion-safe:animate-wave-in ${
                  i === h ? "bg-white" : "bg-citron-400"
                } ${pct === 0 ? "h-[3px] opacity-30" : ""}`}
                style={{ height: pct ? `${pct}%` : undefined, animationDelay: `${i * 18}ms` }}
              />
            </span>
          );
        })}
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-3 text-xs text-zinc-500">
        <span>{shortDay(data[0].day)}</span>
        <p className="text-sm text-zinc-400" aria-live="polite">
          {shortDay(data[h].day)}: <span className="font-semibold text-white tabular-nums">{num(data[h].plays)}</span> {t("ekout")}
        </p>
        <span>{shortDay(data[data.length - 1].day)}</span>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="px-5 py-4 sm:px-6">
      <p className="text-2xl font-bold tracking-tight text-white tabular-nums sm:text-[1.75rem]">{num(value)}</p>
      <p className="mt-0.5 text-sm text-zinc-500">{label}</p>
    </div>
  );
}

export function ArtistCockpit(p: Props) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);
  const recent = p.daily.reduce((s, d) => s + d.plays, 0);
  const half = Math.floor(p.daily.length / 2);
  const before = p.daily.slice(0, half).reduce((s, d) => s + d.plays, 0);
  const after = p.daily.slice(half).reduce((s, d) => s + d.plays, 0);
  const trend = before > 0 ? Math.round(((after - before) / before) * 100) : after > 0 ? 100 : 0;
  const lvl = progressFor("plays", p.totalPlays);
  const pctLvl = Math.round(lvl.progress * 100);

  const ghost =
    "inline-flex items-center gap-2 rounded-lg border border-zinc-800 px-3 py-2 text-sm font-medium text-zinc-200 transition-colors hover:border-zinc-600 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-citron-400";

  return (
    <section aria-label={t("Rezime atis la")} className="space-y-6">
      {/* ===== AKÈY ===== */}
      <header className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <span className="block h-16 w-16 shrink-0 overflow-hidden rounded-full bg-zinc-800 ring-1 ring-zinc-700 sm:h-[72px] sm:w-[72px]">
            {p.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.avatarUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              <span className="flex h-full items-center justify-center text-2xl font-bold text-zinc-300">{p.name.charAt(0).toUpperCase()}</span>
            )}
          </span>
          <div className="min-w-0">
            <h1 className="break-words">
              <span className={`${playfair.className} block text-xl italic leading-tight text-citron-400 sm:text-2xl`}>{p.greeting},</span>
              <span className="block text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">{p.name}</span>
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-zinc-400">
              {p.verified && (
                <span className="inline-flex items-center gap-1 text-sky-300">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-sky-500 text-white">{I.check}</span>
                  {t("Verifye")}
                </span>
              )}
              {p.pro && <span className="rounded border border-citron-400/50 px-1.5 py-px text-xs font-semibold text-citron-300">{t("Pro")}</span>}
              {p.memberCode && (
                <Link href="/manm/dashboard" className="text-zinc-400 underline decoration-zinc-700 underline-offset-4 hover:text-white hover:decoration-zinc-400">
                  {t("Manm")}: {p.memberCode}
                </Link>
              )}
            </div>
          </div>
        </div>
        <Link
          href="/upload"
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-citron-400 px-5 py-3 font-semibold text-black transition-colors hover:bg-citron-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-citron-400"
        >
          {I.plus}
          {t("Pibliye yon nouvo chante")}
        </Link>
      </header>

      {/* Bouton segondè yo */}
      <div className="flex flex-wrap gap-2">
        <Link href={`/atis/${p.artistId}`} className={ghost}>
          {I.eye}
          {t("Paj piblik mwen")}
        </Link>
        <Link href="/pwofil" className={ghost}>
          {I.edit}
          {t("Modifye pwofil")}
        </Link>
        <Link href={p.pro ? "/live/nouvo" : "/pwofil"} className={ghost}>
          {I.live}
          {p.pro ? t("Fè yon live") : t("Live (Pro)")}
        </Link>
        <Link href="/reels/nouvo" className={ghost}>
          {I.plus}
          {p.pro ? t("Pibliye yon Reel") : t("Reels (Pro)")}
        </Link>
        <button
          type="button"
          onClick={async () => {
            if ((await shareLink(`/don/${p.artistId}`, `Sipòte ${p.name} sou UpMizik`, p.shareText)) === "copied") {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }
          }}
          className={ghost}
        >
          {I.heart}
          {copied ? t("Lyen kopye") : t("Lyen don mwen")}
        </button>
      </div>

      {/* ===== GRAFIK 30 JOU + CHIF YO ===== */}
      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/50">
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-sm text-zinc-400">{t("Ekout 30 dènye jou yo")}</h2>
              <p className="mt-1 text-4xl font-bold tracking-tight text-white tabular-nums sm:text-5xl">{num(recent)}</p>
              <p className={`mt-1 text-sm ${trend > 0 ? "text-emerald-400" : trend < 0 ? "text-red-400" : "text-zinc-500"}`}>
                {trend > 0 ? "+" : trend < 0 ? "−" : ""}
                {t("{n} % konpare ak 15 jou anvan yo", { n: Math.abs(trend) })}
              </p>
            </div>
            <Link href="/dashboard/estatistik" className="text-sm font-medium text-citron-300 underline-offset-4 hover:underline">
              {t("Tout estatistik yo")}
            </Link>
          </div>
          <div className="mt-6">
            {p.daily.length > 1 ? <Waveform data={p.daily} /> : <p className="py-10 text-center text-sm text-zinc-500">{t("Grafik la ap parèt depi w gen premye ekout ou yo.")}</p>}
          </div>
        </div>

        <div className="grid grid-cols-2 border-t border-zinc-800 lg:grid-cols-4 [&>*]:border-zinc-800 [&>*:nth-child(odd)]:border-r lg:[&>*]:border-r lg:[&>*:last-child]:border-r-0 [&>*:nth-child(-n+2)]:border-b lg:[&>*]:border-b-0">
          <Stat label={t("Total ekout")} value={p.totalPlays} />
          <Stat label={t("Chante")} value={p.songs} />
          <Stat label={t("Kòmantè")} value={p.comments} />
          {p.followers === null ? (
            <Link href="/pwofil" className="group block px-5 py-4 sm:px-6">
              <p className="text-sm font-semibold text-citron-300 group-hover:underline">{t("Abone yo")}</p>
              <p className="mt-0.5 text-sm text-zinc-500">{t("Vin Pro pou fanatik yo ka abone nan ou")}</p>
            </Link>
          ) : (
            <Stat label={t("Abone")} value={p.followers} />
          )}
        </div>
      </div>

      {/* ===== BALANS + OBJEKTIF ===== */}
      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div className="flex flex-col rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-6">
          <h2 className="text-sm text-zinc-400">{t("Balans disponib")}</h2>
          <p className="mt-1 text-4xl font-bold tracking-tight text-white tabular-nums">{formatMicroUSD(p.availableMicro)}</p>
          <p className="mt-2 text-sm text-zinc-500">
            {t("Mwa sa a")}: <span className="font-medium text-zinc-300 tabular-nums">{formatMicroUSD(p.monthMicro)}</span>
          </p>
          <Link
            href="/dashboard/finans"
            className="mt-6 inline-flex w-fit items-center rounded-lg border border-citron-400/60 px-4 py-2 text-sm font-semibold text-citron-300 transition-colors hover:bg-citron-400 hover:text-black sm:mt-auto"
          >
            {t("Mande retrè")}
          </Link>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm text-zinc-400">{t("Objektif ou")}</h2>
            <p className="text-sm text-zinc-500">{lvl.next ? t("Pwochen nivo: {name}", { name: t(lvl.next.name) }) : t("Ou rive nan pi wo nivo a!")}</p>
          </div>
          <p className="mt-1 text-4xl font-bold tracking-tight text-white tabular-nums">
            {num(p.totalPlays)}
            {lvl.next && <span className="text-lg font-medium text-zinc-500"> / {num(lvl.next.threshold)} {t("ekout")}</span>}
          </p>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-zinc-800" role="progressbar" aria-valuenow={pctLvl} aria-valuemin={0} aria-valuemax={100} aria-label={t("Objektif ou")}>
            <div className="h-full rounded-full bg-citron-400" style={{ width: `${pctLvl}%` }} />
          </div>
          {/* Etap nivo yo, nan lòd */}
          <ol className="mt-4 grid grid-cols-5 gap-2">
            {PLAY_LEVELS.slice(1).map((l) => {
              const reached = p.totalPlays >= l.threshold;
              return (
                <li key={l.threshold} title={t(l.name)} className="min-w-0">
                  <span className={`block h-1 rounded-full ${reached ? "bg-citron-400" : "bg-zinc-800"}`} aria-hidden />
                  <span className={`mt-1.5 block truncate text-xs tabular-nums ${reached ? "text-zinc-200" : "text-zinc-500"}`}>{formatPlays(l.threshold)}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-sm text-zinc-400">
            {lvl.next
              ? t("Ankò {n} ekout pou w rive « {name} ».", { n: num(lvl.next.threshold - p.totalPlays), name: t(lvl.next.name) })
              : t("Bravo! Ou se yon lejand sou UpMizik.")}
          </p>
        </div>
      </div>

      {/* ===== ALE DIRÈK NAN YON SEKSYON ===== */}
      <nav aria-label={t("Seksyon dashboard la")} className="-mx-4 flex gap-1 overflow-x-auto border-b border-zinc-800 px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {[
          ["#mesaj", t("Mesaj jounen an")],
          ["#stati", t("Stati")],
          ["#nouvo-pos", t("Pòs")],
          ["#boost", t("Boost")],
          ["#nivo", t("Nivo")],
          ["#chante", t("Chante mwen")],
        ].map(([href, label]) => (
          <a
            key={href}
            href={href}
            className="-mb-px shrink-0 border-b-2 border-transparent px-3 py-3 text-sm font-medium text-zinc-400 transition-colors hover:border-citron-400 hover:text-white"
          >
            {label}
          </a>
        ))}
      </nav>
    </section>
  );
}
