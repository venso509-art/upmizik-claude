"use client";

import Link from "next/link";
import { useT } from "@/components/LangProvider";
import { LineIcon } from "@/components/LineIcon";
import { formatHTG } from "@/lib/donations";
import { PRO_OPTIONS, usd, type ArtistPlanCode, type PlanQuote, type ProOption } from "@/lib/plans";

// Plan an moun nan chwazi lè l ap enskri. Pri yo soti nan tab plans la (plan_quote).
export type SignupPlan = "listener" | ArtistPlanCode;

// Tit ak peryòd yon plan atis, pou rezime peman an
export function planLabel(q: PlanQuote, t: (s: string, v?: Record<string, string | number>) => string) {
  if (q.code === "artist_starter") return t("Atis Starter: premye ane (12 mwa)");
  return q.months === 1 ? t("Atis Pro: 1 mwa") : t("Atis Pro: {n} mwa", { n: q.months });
}

const box =
  "block w-full cursor-pointer rounded-xl border p-4 text-left transition focus-within:ring-2 focus-within:ring-fuchsia-500/60";
const on = "border-fuchsia-500 bg-fuchsia-500/10";
const off = "border-zinc-800 bg-zinc-900 hover:border-zinc-600";

export function SignupPlanPicker({
  quotes,
  value,
  onChange,
  withListener = true,
}: {
  quotes: Record<string, PlanQuote>;
  value: SignupPlan;
  onChange: (v: SignupPlan) => void;
  withListener?: boolean;
}) {
  const { t } = useT();
  const starter = quotes.artist_starter;
  const proSelected = value !== "listener" && value !== "artist_starter";
  const proCode: ProOption = proSelected ? (value as ProOption) : "artist_pro_monthly";
  const pro = quotes[proCode];

  const option = (v: SignupPlan, checked: boolean, children: React.ReactNode) => (
    <label className={`${box} ${checked ? on : off}`}>
      <input type="radio" name="plan_choice" value={v} checked={checked} onChange={() => onChange(v)} className="sr-only" />
      {children}
    </label>
  );
  const head = (icon: Parameters<typeof LineIcon>[0]["name"], title: React.ReactNode, price: React.ReactNode, hint: string) => (
    <span className="flex items-start gap-3">
      <LineIcon name={icon} className="mt-0.5 h-5 w-5 shrink-0 text-zinc-300" />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-semibold text-white">{title}</span>
          <span className="shrink-0 text-sm font-semibold tabular-nums text-white">{price}</span>
        </span>
        <span className="mt-0.5 block text-xs text-zinc-400">{hint}</span>
      </span>
    </span>
  );

  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium text-zinc-300">{t("Chwazi plan ou")}</legend>
      <div className="space-y-2.5">
        {withListener &&
          option("listener", value === "listener", head("headphones", t("Koutè"), t("Gratis"), t("Koute, sove mizik, sipòte atis yo")))}

        {starter &&
          option(
            "artist_starter",
            value === "artist_starter",
            head("mic", t("Atis Starter"), <>{usd(starter.amount_usd)} <span className="font-normal text-zinc-400">{t("/ ane")}</span></>,
              t("Pibliye san limit, 85% pou ou sou don ak vant")),
          )}

        {pro && (
          <div className={`${box} ${proSelected ? on : off}`}>
            <label className="block cursor-pointer">
              <input type="radio" name="plan_choice" value={proCode} checked={proSelected} onChange={() => onChange(proCode)} className="sr-only" />
              {head(
                "star",
                <span className="inline-flex items-center gap-2">
                  {t("Atis Pro")}
                  <span className="rounded-full bg-citron-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-950">{t("Rekòmande")}</span>
                </span>,
                <>
                  {usd(pro.amount_usd)}{" "}
                  <span className="font-normal text-zinc-400">{pro.months === 1 ? t("/ mwa") : t("/ {n} mwa", { n: pro.months })}</span>
                </>,
                t("Tout Starter, plis live, badj PRO ak plis vizibilite"),
              )}
            </label>
            {proSelected && (
              <div className="mt-3 grid grid-cols-3 gap-1.5 pl-8" role="radiogroup" aria-label={t("Peryòd peman")}>
                {PRO_OPTIONS.map((o) => {
                  const q = quotes[o];
                  if (!q) return null;
                  const sel = o === proCode;
                  return (
                    <button
                      key={o}
                      type="button"
                      role="radio"
                      aria-checked={sel}
                      onClick={() => onChange(o)}
                      className={`rounded-lg border px-2 py-2 text-center text-xs transition ${sel ? "border-fuchsia-400 bg-fuchsia-500/20 text-white" : "border-zinc-700 text-zinc-300 hover:border-zinc-500"}`}
                    >
                      <span className="block font-semibold">{q.months === 1 ? t("1 mwa") : t("{n} mwa", { n: q.months })}</span>
                      <span className="block tabular-nums">{usd(q.amount_usd)}</span>
                      <span className="mt-0.5 block text-[10px] text-zinc-400">
                        {q.grants_verified_badge ? t("Badj verifye") : q.discount_percent > 0 ? `-${q.discount_percent}%` : " "}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
      {value !== "listener" && quotes[value] && (
        <p className="mt-2 text-xs text-zinc-500">
          {t("Ou ap peye {usd} ({htg}) sou MonCash oswa NatCash apre fòm nan.", { usd: usd(quotes[value].amount_usd), htg: formatHTG(quotes[value].amount_htg) })}
        </p>
      )}
      <Link href="/plan" className="mt-2 inline-block text-xs font-medium text-fuchsia-400 hover:text-fuchsia-300">
        {t("Konpare tout plan yo")}
      </Link>
    </fieldset>
  );
}
