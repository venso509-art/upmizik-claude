"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { withdrawalAction } from "@/app/admin/actions";
import { formatMicroUSD } from "@/lib/money";
import { usePayRate } from "@/components/admin/PayDay";

export type WithdrawalAdminRow = {
  id: string;
  artist_name: string | null;
  amount_micro: number;
  method: "moncash" | "natcash";
  phone: string;
  status: "pending" | "approved" | "paid" | "rejected" | "failed";
  htg_per_usd: number | null;
  amount_htg: number | null;
  reference: string | null;
  admin_note: string | null;
  requested_at: string;
  approved_at: string | null;
  closed_at: string | null;
  available_micro: number | null;
};

const STATUS: Record<WithdrawalAdminRow["status"], { label: string; cls: string }> = {
  pending: { label: "Ap tann", cls: "text-amber-200 ring-amber-500/40" },
  approved: { label: "Apwouve (pou peye)", cls: "text-sky-200 ring-sky-500/40" },
  paid: { label: "Peye", cls: "text-emerald-200 ring-emerald-500/40" },
  rejected: { label: "Rejte", cls: "text-red-200 ring-red-500/40" },
  failed: { label: "Pa pase", cls: "text-red-200 ring-red-500/40" },
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("fr-HT", { dateStyle: "short", timeStyle: "short", timeZone: "America/Port-au-Prince" });

function Row({ w, canAct }: { w: WithdrawalAdminRow; canAct: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const [paying, setPaying] = useState(false);
  const [rate, setRate] = useState("");
  const [reference, setReference] = useState("");
  const usd = formatMicroUSD(w.amount_micro);
  const dayRate = usePayRate();
  // the row's own rate if typed, otherwise the rate of the day from the Jou peman box
  const rateNum = rate ? Number(rate.replace(",", ".")) : dayRate ?? NaN;
  const htg = Number.isFinite(rateNum) && rateNum > 0 ? Math.round((w.amount_micro * rateNum) / 10_000) / 100 : null;

  function run(action: "approve" | "reject" | "fail" | "pay", opts: { note?: string; htgPerUsd?: number; reference?: string } = {}) {
    setError(undefined);
    startTransition(async () => {
      const res = await withdrawalAction(w.id, action, opts);
      if (res.error) setError(res.error);
      else setPaying(false);
      router.refresh();
    });
  }

  function reject(action: "reject" | "fail") {
    const reason = window.prompt(action === "reject" ? `Poukisa ou rejte retrè ${usd} la? (atis la ap wè rezon an)` : `Poukisa transfè ${usd} la pa pase?`);
    if (!reason?.trim()) return;
    run(action, { note: reason.trim() });
  }

  function pay() {
    if (!htg || !reference.trim()) {
      setError("Mete to a (oswa to jou a anlè) ak referans lan.");
      return;
    }
    const methodLabel = w.method === "moncash" ? "MonCash" : "NatCash";
    if (!window.confirm(`Konfime ou voye ${htg.toLocaleString("fr-HT")} HTG (${usd} a ${rateNum}) sou ${methodLabel} ${w.phone}?\nReferans: ${reference.trim()}\n\nSa pa ka anile.`)) return;
    run("pay", { htgPerUsd: rateNum, reference: reference.trim() });
  }

  const open = w.status === "pending" || w.status === "approved";
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="w-28 shrink-0 text-zinc-500">{when(w.requested_at)}</span>
        <span className="min-w-[140px] font-semibold text-white">{w.artist_name ?? "Kont efase"}</span>
        <span className="font-bold tabular-nums text-citron-300">{usd}</span>
        <span className="text-zinc-300">
          {w.method === "moncash" ? "MonCash" : "NatCash"} · <span className="tabular-nums">{w.phone}</span>
        </span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs ring-1 ${STATUS[w.status].cls}`}>{STATUS[w.status].label}</span>
        {open && w.available_micro != null && (
          <span className="text-xs text-zinc-500">Balans disponib apre bloke: {formatMicroUSD(w.available_micro)}</span>
        )}
      </div>
      {(w.reference || w.admin_note || w.amount_htg) && (
        <p className="mt-1 text-xs text-zinc-500">
          {w.amount_htg != null && `${Number(w.amount_htg).toLocaleString("fr-HT")} HTG a ${w.htg_per_usd} · `}
          {w.reference && `Ref: ${w.reference} · `}
          {w.admin_note}
        </p>
      )}
      {canAct && open && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {w.status === "pending" && (
            <button type="button" disabled={pending} onClick={() => run("approve")}
              className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-sky-400 disabled:opacity-50">
              Apwouve
            </button>
          )}
          {w.status === "approved" && !paying && (
            <button type="button" disabled={pending} onClick={() => setPaying(true)}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50">
              Make peye…
            </button>
          )}
          {w.status === "approved" && paying && (
            <>
              <input value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.,]/g, ""))} inputMode="decimal" placeholder={dayRate ? `To: ${dayRate}` : "To HTG (egz: 131.5)"}
                className="w-40 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white" />
              <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={100} placeholder="Referans tranzaksyon"
                className="w-44 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-white" />
              {htg != null && <span className="text-xs text-zinc-300">= {htg.toLocaleString("fr-HT")} HTG</span>}
              <button type="button" disabled={pending} onClick={pay}
                className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50">
                Konfime peman an
              </button>
              <button type="button" onClick={() => setPaying(false)} className="text-xs text-zinc-400 hover:text-white">Anile</button>
            </>
          )}
          <button type="button" disabled={pending} onClick={() => reject("reject")}
            className="rounded-lg border border-red-900/70 px-3 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-600 hover:text-white disabled:opacity-50">
            Rejte
          </button>
          {w.status === "approved" && (
            <button type="button" disabled={pending} onClick={() => reject("fail")}
              className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-zinc-500 disabled:opacity-50">
              Transfè a pa pase
            </button>
          )}
        </div>
      )}
      {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
    </li>
  );
}

export function WithdrawalQueue({ rows, canAct }: { rows: WithdrawalAdminRow[]; canAct: boolean }) {
  if (rows.length === 0) return <p className="py-4 text-center text-sm text-zinc-500">Poko gen demann retrè USD.</p>;
  return <ul className="divide-y divide-zinc-800/70">{rows.map((w) => <Row key={w.id} w={w} canAct={canAct} />)}</ul>;
}
