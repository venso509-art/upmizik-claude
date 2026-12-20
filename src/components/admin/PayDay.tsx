"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { formatMicroUSD } from "@/lib/money";

// The HTG rate of the day, typed once and used by every payment form on the page.
// Kept in localStorage for the current Haiti day only.
const PayRateContext = createContext<number | null>(null);
export const usePayRate = () => useContext(PayRateContext);

function haitiDay() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Port-au-Prince" });
}

export type PayDaySummary = {
  approved_n: number;
  approved_micro: number;
  pending_n: number;
  pending_micro: number;
  collaborators_n: number;
  collaborators_micro: number;
};

export function PayDay({ summary, canPay, children }: { summary: PayDaySummary | null; canPay: boolean; children: React.ReactNode }) {
  const [rate, setRate] = useState("");
  const storageKey = `upmizik-pay-rate-${haitiDay()}`;

  useEffect(() => {
    const saved = window.localStorage.getItem(storageKey);
    if (saved) setRate(saved);
  }, [storageKey]);

  function change(v: string) {
    const clean = v.replace(",", ".").replace(/[^\d.]/g, "");
    setRate(clean);
    if (clean) window.localStorage.setItem(storageKey, clean);
    else window.localStorage.removeItem(storageKey);
  }

  const num = Number(rate);
  const valid = Number.isFinite(num) && num >= 50 && num <= 500 ? num : null;
  const totalMicro = summary ? Number(summary.approved_micro) + Number(summary.collaborators_micro) : 0;
  const totalHtg = valid ? Math.round((totalMicro * valid) / 10_000) / 100 : null;
  const dayOfMonth = Number(new Date().toLocaleDateString("en-US", { timeZone: "America/Port-au-Prince", day: "numeric" }));

  return (
    <PayRateContext.Provider value={valid}>
      <section className="mt-8 rounded-2xl border border-citron-400/30 bg-citron-400/5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-white">Jou peman {dayOfMonth === 15 && <span className="text-citron-300">(jodi a)</span>}</h2>
            <p className="mt-0.5 text-sm text-zinc-400">Peman yo fèt chak 15 nan mwa a. Ou ka peye yon lòt jou si gen ijans.</p>
          </div>
          {canPay && (
            <label className="text-sm text-zinc-300">
              To HTG jodi a (pou 1 USD)
              <input
                value={rate}
                onChange={(e) => change(e.target.value)}
                inputMode="decimal"
                placeholder="egz: 131.5"
                className="mt-1 block w-40 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
              {rate && !valid && <span className="mt-1 block text-xs text-red-300">Ant 50 ak 500</span>}
            </label>
          )}
        </div>
        {summary && (
          <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-zinc-500">Retrè apwouve pou peye</dt>
              <dd className="tabular-nums text-white">{summary.approved_n} · {formatMicroUSD(summary.approved_micro)}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Kolaboratè pou peye</dt>
              <dd className="tabular-nums text-white">{summary.collaborators_n} · {formatMicroUSD(summary.collaborators_micro)}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Retrè pou apwouve</dt>
              <dd className="tabular-nums text-white">{summary.pending_n} · {formatMicroUSD(summary.pending_micro)}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-500">Total pou voye</dt>
              <dd className="font-bold tabular-nums text-citron-300">
                {formatMicroUSD(totalMicro)}
                {totalHtg != null && <span className="ml-1 text-xs font-normal text-zinc-300">= {totalHtg.toLocaleString("fr-HT")} HTG</span>}
              </dd>
            </div>
          </dl>
        )}
      </section>
      {children}
    </PayRateContext.Provider>
  );
}
