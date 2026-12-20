"use client";

import { useState } from "react";
import { useFormState } from "react-dom";
import { requestWithdrawal } from "@/app/dashboard/finans/actions";
import { DONATION_METHODS, type DonationMethod } from "@/lib/donations";
import { formatMicroUSD, microToUsdInput, parseUsdToMicro } from "@/lib/money";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/auth/ui";
import { useT } from "@/components/LangProvider";

// USD withdrawal request: amount in dollars, MonCash or NatCash number, withdrawal PIN.
export function WithdrawForm({
  availableMicro,
  minMicro,
  defaultPhone,
}: {
  availableMicro: number;
  minMicro: number;
  defaultPhone?: string | null;
}) {
  const { t } = useT();
  const [state, formAction] = useFormState(requestWithdrawal, undefined);
  const [method, setMethod] = useState<DonationMethod>("moncash");
  const [amount, setAmount] = useState("");

  const micro = amount === "" ? null : parseUsdToMicro(amount);
  const tooLow = micro !== null && micro < minMicro;
  const tooHigh = micro !== null && micro > availableMicro;
  // whole cents only
  const allCents = Math.floor(availableMicro / 10_000) * 10_000;

  if (state?.message) return <FormMessage message={t(state.message)} />;

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="method" value={method} />
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(DONATION_METHODS) as DonationMethod[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setMethod(key)}
            className={`rounded-xl border px-3 py-3 text-sm font-semibold transition ${
              method === key ? "border-citron-400 bg-citron-400/10 text-white" : "border-zinc-700 text-zinc-400 hover:border-zinc-500"
            }`}
          >
            {DONATION_METHODS[key].label}
          </button>
        ))}
      </div>

      <Field label={t("Nimewo {method} ou", { method: DONATION_METHODS[method].label })}>
        <input name="phone" type="tel" required defaultValue={defaultPhone ?? ""} placeholder={t("Egz: 3412 3456")} className={inputClass} />
      </Field>

      <Field label={t("Montan (USD)")}>
        <div className="flex gap-2">
          <input
            name="amount"
            inputMode="decimal"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))}
            placeholder={`${microToUsdInput(minMicro)} – ${microToUsdInput(allCents)}`}
            className={inputClass}
          />
          <button
            type="button"
            onClick={() => setAmount(microToUsdInput(allCents))}
            className="whitespace-nowrap rounded-lg border border-zinc-700 px-3 text-sm text-zinc-300 transition hover:border-zinc-500 hover:text-white"
          >
            {t("Retire tout")}
          </button>
        </div>
      </Field>

      <Field label={t("PIN retrè ou")}>
        <input name="pin" type="password" inputMode="numeric" autoComplete="off" required pattern="\d{4,6}" maxLength={6} placeholder="••••" className={`${inputClass} tracking-[0.5em]`} />
      </Field>

      <p className="text-xs text-zinc-500">{t("Peman yo fèt chak 15 nan mwa a. Ou resevwa lajan an an goud, ak to dola jou nou peye a.")}</p>

      {tooLow && <FormMessage error={t("Montan minimòm lan se {x}.", { x: formatMicroUSD(minMicro) })} />}
      {tooHigh && <FormMessage error={t("Montan an depase balans disponib ou ({x}).", { x: formatMicroUSD(availableMicro) })} />}
      <FormMessage error={state?.error ? t(state.error) : undefined} />

      {tooLow || tooHigh ? (
        <button type="button" disabled className="w-full cursor-not-allowed rounded-lg bg-zinc-800 px-4 py-3 font-semibold text-zinc-500">
          {t("Mande retrè a")}
        </button>
      ) : (
        <SubmitButton>{t("Mande retrè a")}</SubmitButton>
      )}
    </form>
  );
}
