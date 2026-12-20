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
      { label: tk("Top 10 ak trofe sètifikasyon"), cells: [false, true, true] },
      { label: tk("Achte Boost pou parèt anlè"), cells: [false, true, true] },
      { label: tk("Badj PRO"), cells: [false, false, true] },
      { label: tk("An premye nan lis atis yo"), cells: [false, false, true] },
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

const CTA_BASE = "block w-full rounded-full px-5 py-3 text-center text-sm font-bold transition";
function Cta({ href, onClick, children, primary, disabled }: { href?: string; onClick?: () => void; children: React.ReactNode; primary?: boolean; disabled?: boolean }) {
  const cls = `${CTA_BASE} ${disabled ? "cursor-default bg-zinc-800 text-zinc-400" : primary ? "btn-primary" : "border border-zinc-600 text-white hover:border-white"}`;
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

  const current = (f: Family) =>
    (f === "listener" && viewer.kind === "listener") ||
    (isArtist && f === "pro" && viewer.proActive) ||
    (isArtist && f === "starter" && viewer.starterActive && !viewer.proActive);

  // Bouton pou yon plan atis, dapre eta moun nan
  function artistCta(q: PlanQuote, family: "starter" | "pro", small = false) {
    const title = family === "starter" ? t("Atis Starter") : t("Atis Pro");
    const primary = family === "pro" && !small;
    if (viewer.kind === "guest") return <Cta href="/enskri?wol=atis" primary={primary}>{t("Kòmanse kòm atis")}</Cta>;
    if (viewer.kind === "listener") return <Cta href="/vin-atis" primary={primary}>{t("Vin atis")}</Cta>;
    if (viewer.kind === "artist_pending") return <Cta disabled>{t("Kont ou ap tann apwobasyon")}</Cta>;
    if (viewer.pendingPayment) return <Cta disabled>{t("Peman ou ap tann validasyon")}</Cta>;
    const active = family === "starter" ? viewer.starterActive && !viewer.proActive : viewer.proActive;
    return (
      <Cta primary={primary} onClick={() => setCheckout({ quote: q, title })}>
        {active ? t("Pwolonje plan an") : family === "starter" ? t("Chwazi Starter") : t("Chwazi Pro")}
      </Cta>
    );
  }

  // Yon kat: tout seksyon yo gen menm wotè sou 3 kat yo, konsa yo aliyen nèt
  function Card({
    family,
    title,
    tagline,
    selector,
    price,
    priceNote,
    note,
    features,
    cta,
    highlight,
  }: {
    family: Family;
    title: string;
    tagline: string;
    selector?: React.ReactNode;
    price: React.ReactNode;
    priceNote: React.ReactNode;
    note?: React.ReactNode;
    features: string[];
    cta: React.ReactNode;
    highlight?: boolean;
  }) {
    return (
      <section className={`relative flex flex-col rounded-2xl bg-zinc-900 p-7 ${highlight ? "ring-2 ring-citron-400" : ""}`}>
        {highlight && <span className="absolute -top-3 left-7 rounded-full bg-citron-400 px-3 py-1 text-xs font-bold text-zinc-950">{t("Pi bon chwa pou atis")}</span>}
        <div className="flex h-7 items-center justify-between">
          <h2 className="text-xl font-bold text-white">{title}</h2>
          {current(family) && <span className="rounded-full bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-300">{t("Plan ou")}</span>}
        </div>
        <p className="mt-1 h-5 text-sm text-zinc-400">{tagline}</p>
        <div className="mt-5 h-10">{selector}</div>
        <div className="mt-4 flex h-12 items-end">{price}</div>
        <p className="mt-1 h-5 text-sm tabular-nums text-zinc-500">{priceNote}</p>
        <div className="mt-3 flex h-9 items-center">{note}</div>
        <ul className="mt-5 flex-1 space-y-3 border-t border-zinc-800 pt-5 text-sm">
          {features.map((f) => (
            <li key={f} className="flex gap-3 text-zinc-300">
              <LineIcon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-citron-400" />
              <span>{t(f)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-8">{cta}</div>
      </section>
    );
  }

  const bigPrice = (value: string, suffix: string, strike?: string) => (
    <p className="flex items-baseline gap-2">
      <span className="text-4xl font-bold tracking-tight text-white tabular-nums">{value}</span>
      {strike && <span className="text-lg text-zinc-500 line-through tabular-nums">{strike}</span>}
      <span className="text-base font-medium text-zinc-400">{suffix}</span>
    </p>
  );

  return (
    <>
      {/* ===== 3 KAT YO ===== */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card
          family="listener"
          title={t("Koutè")}
          tagline={t("Pou fanatik mizik ayisyen")}
          price={bigPrice(t("Gratis"), "")}
          priceNote={t("Pou toujou")}
          features={PLAN_FEATURES.listener}
          cta={viewer.kind === "guest" ? <Cta href="/enskri">{t("Kreye kont gratis")}</Cta> : <Cta disabled>{t("Enkli nan kont ou")}</Cta>}
        />
        <Card
          family="starter"
          title={t("Atis Starter")}
          tagline={t("Pou atis k ap kòmanse")}
          price={bigPrice(usd(starter.amount_usd), t("/ ane"))}
          priceNote={<>{t("≈ {price} / mwa", { price: perMonth(starter) })} · {formatHTG(starter.amount_htg)}</>}
          features={PLAN_FEATURES.artist_starter}
          cta={artistCta(starter, "starter")}
        />
        <Card
          family="pro"
          highlight
          title={t("Atis Pro")}
          tagline={t("Pou atis ki vle grandi")}
          selector={
            <div className="grid h-10 grid-cols-3 gap-1 rounded-full bg-zinc-950 p-1" role="radiogroup" aria-label={t("Peryòd peman")}>
              {PRO_OPTIONS.map((o) => (
                <button
                  key={o}
                  type="button"
                  role="radio"
                  aria-checked={option === o}
                  onClick={() => setOption(o)}
                  className={`rounded-full text-sm font-semibold transition ${option === o ? "bg-white text-zinc-950" : "text-zinc-400 hover:text-white"}`}
                >
                  {optionLabel[o]}
                </button>
              ))}
            </div>
          }
          price={bigPrice(usd(pro.amount_usd), periodSuffix(pro), pro.discount_percent > 0 ? usd(pro.list_price_usd) : undefined)}
          priceNote={<>{pro.months > 1 && <>{t("≈ {price} / mwa", { price: perMonth(pro) })} · </>}{formatHTG(pro.amount_htg)}</>}
          note={
            pro.discount_percent > 0 ? (
              <span className="rounded-full bg-emerald-500/10 px-3 py-1.5 text-sm font-semibold text-emerald-300">
                {t("Ekonomize {amount} ({n}%)", { amount: usd(pro.savings_usd), n: pro.discount_percent })}
              </span>
            ) : pro.grants_verified_badge ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1D9BF0]/10 px-3 py-1.5 text-sm font-semibold text-sky-200">
                <VerifiedBadge className="!ml-0" /> {t("Badj verifye enkli")}
              </span>
            ) : (
              <span className="text-sm text-zinc-500">{t("Peye mwa pa mwa")}</span>
            )
          }
          features={PLAN_FEATURES.artist_pro}
          cta={artistCta(pro, "pro")}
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
