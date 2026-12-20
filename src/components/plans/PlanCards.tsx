"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import { useT } from "@/components/LangProvider";
import { LineIcon } from "@/components/LineIcon";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { PlanCheckout } from "@/components/plans/PlanCheckout";
import { formatHTG } from "@/lib/donations";
import { tk } from "@/lib/i18n/core";
import { PLAN_FEATURES, PRO_OPTIONS, usd, type PlanQuote, type ProOption } from "@/lib/plans";

// Eta moun ki ap gade paj la (pou bouton yo di bon bagay la)
export type Viewer =
  | { kind: "guest" }
  | { kind: "listener" }
  | { kind: "artist_pending" }
  | { kind: "artist"; starterActive: boolean; proActive: boolean; pendingPayment: boolean };

type Props = { quotes: Record<string, PlanQuote>; viewer: Viewer };
type Family = "listener" | "starter" | "pro";
type Cell = boolean | string; // ✓ / — / yon tèks kout

// Tablo konparezon an: chak liy = yon avantaj; 3 kolòn = Koutè, Starter, Pro
const COMPARE: { group: string; rows: { label: string; cells: [Cell, Cell, Cell] }[] }[] = [
  {
    group: tk("Koute"),
    rows: [
      { label: tk("Koute tout mizik yo"), cells: [true, true, true] },
      { label: tk("Sove mizik pou koute san entènèt"), cells: [true, true, true] },
      { label: tk("Sipòte atis yo, voye kado"), cells: [true, true, true] },
    ],
  },
  {
    group: tk("Pibliye"),
    rows: [
      { label: tk("Chante, album, EP, mixtape, demo"), cells: [false, tk("San limit"), tk("San limit")] },
      { label: tk("Gwosè fichye odyo"), cells: [false, "50 MB", "100 MB"] },
      { label: tk("Kolaboratè sou yon chante"), cells: [false, "5", "10"] },
      { label: tk("Paj atis ak diskografi"), cells: [false, true, true] },
      { label: tk("Chante an vedèt anlè paj ou"), cells: [false, false, true] },
    ],
  },
  {
    group: tk("Lajan"),
    rows: [
      { label: tk("Pati pa w sou don, kado ak vant"), cells: [false, "85%", "85%"] },
      { label: tk("Vann mizik ou"), cells: [false, true, true] },
      { label: tk("Retire lajan sou MonCash ak NatCash"), cells: [false, true, true] },
      { label: tk("Resevwa kado pandan live"), cells: [false, false, true] },
    ],
  },
  {
    group: tk("Fanatik"),
    rows: [
      { label: tk("Fè live an dirèk"), cells: [false, false, true] },
      { label: tk("Stati 24 è"), cells: [false, false, tk("5 pa jou")] },
      { label: tk("Wè kiyès ki gade ak renmen stati ou"), cells: [false, false, true] },
      { label: tk("Bouton Abone ak notifikasyon nouvo chante"), cells: [false, false, true] },
      { label: tk("Pòs Sosyal pa jou"), cells: [false, "5", "15"] },
      { label: tk("Pòs yo rete vizib"), cells: [false, tk("30 jou"), tk("60 jou")] },
    ],
  },
  {
    group: tk("Vizibilite"),
    rows: [
      { label: tk("Estatistik ekout, stream ak don"), cells: [false, true, true] },
      { label: tk("Estatistik avanse"), cells: [false, false, true] },
      { label: tk("Top 10 ak trofe sètifikasyon"), cells: [false, true, true] },
      { label: tk("Achte Boost pou parèt anlè"), cells: [false, true, true] },
      { label: tk("Boost 24 è gratis chak mwa"), cells: [false, false, "1"] },
      { label: tk("Lyen pwofil kout (upmizik.com/@non)"), cells: [false, false, true] },
      { label: tk("Badj PRO"), cells: [false, false, true] },
      { label: tk("An premye nan lis atis yo"), cells: [false, false, true] },
      { label: tk("Parèt sou paj akèy la ak nan notifikasyon vizitè yo"), cells: [false, false, true] },
      { label: tk("Badj verifye"), cells: [false, false, tk("Ak 12 mwa")] },
    ],
  },
];

function Check({ on }: { on: boolean }) {
  return on ? (
    <LineIcon name="check" className="mx-auto h-5 w-5 text-citron-400" />
  ) : (
    <span className="block text-center text-zinc-600" aria-hidden>
      —
    </span>
  );
}

type Tone = "listener" | "starter" | "pro";

// Koulè chak kat (modèl Venso a): Koutè gri, Starter ble/sian, Pro jòn sitwon UpMizik
const TONE = {
  listener: {
    card: "border border-zinc-700/70",
    pill: "bg-zinc-700 text-zinc-100",
    check: "text-teal-300",
    cta: "border border-teal-400/70 text-white hover:bg-teal-400/10",
  },
  starter: {
    card: "border-2 border-sky-400/80 shadow-[0_0_40px_-8px_rgba(56,189,248,0.45)]",
    pill: "bg-gradient-to-r from-cyan-400 to-blue-500 text-white",
    check: "text-cyan-300",
    cta: "bg-gradient-to-r from-cyan-400 to-blue-500 text-white hover:brightness-110",
  },
  pro: {
    card: "border-2 border-citron-400/90 shadow-[0_0_44px_-8px_rgba(255,215,0,0.45)]",
    pill: "bg-gradient-to-r from-citron-300 to-amber-400 text-zinc-950",
    check: "text-citron-400",
    cta: "bg-gradient-to-r from-citron-300 to-amber-400 text-zinc-950 hover:brightness-105",
  },
} as const;

const CTA_BASE = "block w-full rounded-xl px-5 py-3.5 text-center text-sm font-bold transition";
function Cta({ href, onClick, children, tone, disabled }: { href?: string; onClick?: () => void; children: React.ReactNode; tone: Tone; disabled?: boolean }) {
  const cls = `${CTA_BASE} ${disabled ? "cursor-default bg-zinc-800 text-zinc-400" : TONE[tone].cta}`;
  if (disabled) return <span className={cls}>{children}</span>;
  if (href)
    return (
      <Link href={href} className={cls}>
        {children}
      </Link>
    );
  return (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  );
}

export function PlanCards({ quotes, viewer }: Props) {
  const { t } = useT();
  const [option, setOption] = useState<ProOption>("artist_pro_monthly");
  const [checkout, setCheckout] = useState<{ quote: PlanQuote; title: string } | null>(null);

  const starter = quotes.artist_starter;
  const pro = quotes[option];
  if (!starter || !pro || PRO_OPTIONS.some((o) => !quotes[o])) return null;

  const isArtist = viewer.kind === "artist";
  const perMonth = (q: PlanQuote) => usd(q.amount_usd / q.months);
  const optionLabel: Record<ProOption, string> = { artist_pro_monthly: t("1 mwa"), artist_pro_semi: t("6 mwa"), artist_pro_annual: t("12 mwa") };
  const periodSuffix = (q: PlanQuote) => (q.months === 1 ? t("/ mwa") : q.months === 12 ? t("/ ane") : t("/ 6 mwa"));
  const semi = quotes.artist_pro_semi;

  const current = (f: Family) =>
    (f === "listener" && viewer.kind === "listener") ||
    (isArtist && f === "pro" && viewer.proActive) ||
    (isArtist && f === "starter" && viewer.starterActive && !viewer.proActive);

  // Bouton pou yon plan atis, dapre eta moun nan
  function artistCta(q: PlanQuote, family: "starter" | "pro", small = false) {
    const title = family === "starter" ? t("Atis Starter") : t("Atis Pro");
    const tone: Tone = small ? "listener" : family;
    if (viewer.kind === "guest") return <Cta href={`/enskri?plan=${q.code}`} tone={tone}>{family === "pro" && !small ? t("Debloke Atis Pro") : t("Kòmanse kòm atis")}</Cta>;
    if (viewer.kind === "listener") return <Cta href={`/vin-atis?plan=${q.code}`} tone={tone}>{t("Vin atis")}</Cta>;
    if (viewer.kind === "artist_pending") return <Cta disabled tone={tone}>{t("Kont ou ap tann apwobasyon")}</Cta>;
    if (viewer.pendingPayment) return <Cta disabled tone={tone}>{t("Peman ou ap tann validasyon")}</Cta>;
    const active = family === "starter" ? viewer.starterActive && !viewer.proActive : viewer.proActive;
    return (
      <Cta tone={tone} onClick={() => setCheckout({ quote: q, title })}>
        {active ? t("Pwolonje plan an") : family === "starter" ? t("Chwazi Starter") : t("Debloke Atis Pro")}
      </Cta>
    );
  }

  function Card({ tone, pill, title, price, sub, cta, features }: { tone: Tone; pill: string; title: string; price: React.ReactNode; sub?: React.ReactNode; cta: React.ReactNode; features: string[] }) {
    return (
      <section className={`relative flex flex-col rounded-2xl bg-zinc-900/80 px-7 pb-8 pt-10 ${TONE[tone].card}`}>
        <span className={`absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold uppercase tracking-wide ${TONE[tone].pill}`}>
          {pill}
        </span>
        <h2 className="flex items-center justify-center gap-2 text-center text-xl font-bold uppercase tracking-wide text-white">
          {title}
          {current(tone) && <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-zinc-300">{t("Plan ou")}</span>}
        </h2>
        <div className="mt-4 flex h-14 items-baseline justify-center gap-2">{price}</div>
        <div className="flex h-9 items-start justify-center">{sub}</div>
        <div className="mt-4">{cta}</div>
        <ul className="mt-7 flex-1 space-y-3 border-t border-zinc-700/60 pt-7 text-sm">
          {features.map((f) => (
            <li key={f} className="flex gap-3 text-zinc-200">
              <LineIcon name="check" className={`mt-0.5 h-4 w-4 shrink-0 ${TONE[tone].check}`} />
              <span>{t(f)}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const bigPrice = (value: string, suffix: string, strike?: string) => (
    <>
      <span className="text-5xl font-extrabold tracking-tight text-white tabular-nums">{value}</span>
      {strike && <span className="text-lg text-zinc-500 line-through tabular-nums">{strike}</span>}
      <span className="text-base font-medium text-zinc-400">{suffix}</span>
    </>
  );

  return (
    <>
      {/* ===== BOUTON PERYÒD LA (Atis Pro) ===== */}
      <div className="mb-14 flex justify-center">
        <div className="inline-grid grid-cols-3 overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900 text-xs sm:text-sm" role="radiogroup" aria-label={t("Peryòd peman")}>
          {PRO_OPTIONS.map((o, i) => (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={option === o}
              onClick={() => setOption(o)}
              className={`px-3 py-2.5 font-medium transition sm:px-5 ${i > 0 ? "border-l border-zinc-700" : ""} ${option === o ? "bg-zinc-700 text-white" : "text-zinc-400 hover:text-white"}`}
            >
              {o === "artist_pro_monthly" ? (
                t("Chak mwa")
              ) : o === "artist_pro_semi" ? (
                t("6 mwa (Ekonomize {n}%)", { n: semi.discount_percent })
              ) : (
                <span className="inline-flex items-center gap-1">
                  {t("12 mwa (Badj verifye)")} <LineIcon name="check" className="h-3.5 w-3.5 text-emerald-400" />
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* ===== 3 KAT YO ===== */}
      <div className="grid gap-8 lg:grid-cols-3 lg:gap-6">
        <Card
          tone="listener"
          pill={t("Gratis")}
          title={t("Koutè (Fanatik)")}
          price={bigPrice("$0", t("/ mwa"))}
          cta={viewer.kind === "guest" ? <Cta href="/enskri" tone="listener">{t("Kòmanse koute gratis")}</Cta> : <Cta disabled tone="listener">{t("Enkli nan kont ou")}</Cta>}
          features={PLAN_FEATURES.listener}
        />
        <Card
          tone="starter"
          pill={t("Ideal pou kòmanse")}
          title={t("Atis Starter")}
          price={bigPrice(usd(starter.amount_usd), t("/ ane"))}
          sub={<span className="text-sm tabular-nums text-zinc-500">{t("≈ {price} / mwa", { price: perMonth(starter) })} · {formatHTG(starter.amount_htg)}</span>}
          cta={artistCta(starter, "starter")}
          features={PLAN_FEATURES.artist_starter}
        />
        <Card
          tone="pro"
          pill={t("Pi popilè / Verifye")}
          title={t("Atis Pro")}
          price={bigPrice(usd(pro.amount_usd), periodSuffix(pro), pro.discount_percent > 0 ? usd(pro.list_price_usd) : undefined)}
          sub={
            <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-950/60 px-3 py-1 text-xs text-zinc-300">
              {pro.discount_percent > 0 ? (
                t("Ekonomize {amount} ({n}%)", { amount: usd(pro.savings_usd), n: pro.discount_percent })
              ) : pro.grants_verified_badge ? (
                <>
                  {t("Badj verifye enkli")} <VerifiedBadge className="!ml-0" />
                </>
              ) : (
                <>
                  {t("6 mwa: -{n}% rabè | 12 mwa: Badj verifye", { n: semi.discount_percent })} <LineIcon name="check" className="h-3.5 w-3.5 text-emerald-400" />
                </>
              )}
            </span>
          }
          cta={artistCta(pro, "pro")}
          features={PLAN_FEATURES.artist_pro}
        />
      </div>

      {/* ===== TABLO PRI ATIS PRO ===== */}
      <section className="mt-20">
        <h2 className="text-2xl font-bold tracking-tight text-white">{t("Pri Atis Pro")}</h2>
        <p className="mt-1 text-sm text-zinc-400">{t("Plis ou peye davans, plis ou ekonomize.")}</p>
        <div className="mt-6 overflow-x-auto rounded-2xl bg-zinc-900">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-zinc-400">
                <th className="px-6 py-4 font-medium">{t("Peryòd")}</th>
                <th className="px-6 py-4 font-medium">{t("Ou peye")}</th>
                <th className="px-6 py-4 font-medium">{t("Pri pa mwa")}</th>
                <th className="px-6 py-4 font-medium">{t("Ekonomi")}</th>
                <th className="px-6 py-4 font-medium">{t("Badj verifye")}</th>
                <th className="px-6 py-4" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {PRO_OPTIONS.map((o) => {
                const q = quotes[o];
                return (
                  <tr key={o} className="transition hover:bg-zinc-800/40">
                    <td className="px-6 py-5 font-semibold text-white">{optionLabel[o]}</td>
                    <td className="px-6 py-5 tabular-nums">
                      <span className="font-semibold text-white">{usd(q.amount_usd)}</span>
                      {q.discount_percent > 0 && <span className="ml-2 text-zinc-500 line-through">{usd(q.list_price_usd)}</span>}
                      <span className="block text-xs text-zinc-500">{formatHTG(q.amount_htg)}</span>
                    </td>
                    <td className="px-6 py-5 tabular-nums text-zinc-300">{perMonth(q)}</td>
                    <td className="px-6 py-5">
                      {q.savings_usd > 0 ? (
                        <span className="font-semibold text-emerald-300">
                          −{usd(q.savings_usd)} ({q.discount_percent}%)
                        </span>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                    <td className="px-6 py-5">{q.grants_verified_badge ? <VerifiedBadge className="!ml-0" /> : <span className="text-zinc-600">—</span>}</td>
                    <td className="w-44 px-6 py-5">{artistCta(q, "pro", true)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* ===== TABLO KONPAREZON ===== */}
      <section className="mt-20">
        <h2 className="text-2xl font-bold tracking-tight text-white">{t("Konpare plan yo")}</h2>
        <div className="mt-6 overflow-x-auto rounded-2xl bg-zinc-900">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-800">
                <th className="sticky left-0 bg-zinc-900 px-6 py-5" />
                <th className="w-40 px-4 py-5 text-center font-bold text-white">{t("Koutè")}</th>
                <th className="w-40 px-4 py-5 text-center font-bold text-white">{t("Atis Starter")}</th>
                <th className="w-40 px-4 py-5 text-center font-bold text-citron-400">{t("Atis Pro")}</th>
              </tr>
              <tr className="border-b border-zinc-800 text-xs text-zinc-400">
                <th className="sticky left-0 bg-zinc-900 px-6 pb-4 font-medium">{t("Pri")}</th>
                <th className="px-4 pb-4 text-center font-medium">{t("Gratis")}</th>
                <th className="px-4 pb-4 text-center font-medium tabular-nums">
                  {usd(starter.amount_usd)} {t("/ ane")}
                </th>
                <th className="px-4 pb-4 text-center font-medium tabular-nums">
                  {t("apati {price}", { price: usd(quotes.artist_pro_monthly.amount_usd) })} {t("/ mwa")}
                </th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((g) => (
                <Fragment key={g.group}>
                  <tr>
                    <td colSpan={4} className="sticky left-0 bg-zinc-900 px-6 pb-2 pt-6 text-xs font-semibold text-zinc-500">
                      {t(g.group)}
                    </td>
                  </tr>
                  {g.rows.map((r) => (
                    <tr key={r.label} className="border-t border-zinc-800/60">
                      <td className="sticky left-0 bg-zinc-900 px-6 py-3.5 text-zinc-300">{t(r.label)}</td>
                      {r.cells.map((c, i) => (
                        <td key={i} className="px-4 py-3.5 text-center">
                          {typeof c === "boolean" ? <Check on={c} /> : <span className="font-medium text-white">{t(c)}</span>}
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {checkout && <PlanCheckout quote={checkout.quote} title={checkout.title} onClose={() => setCheckout(null)} />}
    </>
  );
}
