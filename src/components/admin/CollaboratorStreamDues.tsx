"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { payCollaborator } from "@/app/admin/actions";
import { formatMicroUSD } from "@/lib/money";
import { usePayRate } from "@/components/admin/PayDay";

export type CollaboratorStreamDue = {
  key: string;
  owner_name: string | null;
  name: string;
  roles: string | null;
  phone: string | null;
  method: string | null;
  due_micro: number;
  splits: number;
  payable: boolean;
};

function Row({ c, canPay, minMicro }: { c: CollaboratorStreamDue; canPay: boolean; minMicro: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [rate, setRate] = useState("");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string>();
  const usd = formatMicroUSD(c.due_micro);
  const dayRate = usePayRate();
  // the row's own rate if typed, otherwise the rate of the day from the Jou peman box
  const rateNum = rate ? Number(rate.replace(",", ".")) : dayRate ?? NaN;
  const htg = Number.isFinite(rateNum) && rateNum > 0 ? Math.round((c.due_micro * rateNum) / 10_000) / 100 : null;
  const methodLabel = c.method === "moncash" ? "MonCash" : c.method === "natcash" ? "NatCash" : "?";

  function pay() {
    if (!htg || !reference.trim()) {
      setError("Mete to a (oswa to jou a anlè) ak referans lan.");
      return;
    }
    if (!window.confirm(`Konfime ou voye ${htg.toLocaleString("fr-HT")} HTG (${usd} a ${rateNum}) bay ${c.name} sou ${methodLabel} ${c.phone}?\nReferans: ${reference.trim()}\n\nSa pa ka anile.`)) return;
    setError(undefined);
    startTransition(async () => {
      const res = await payCollaborator(c.key, rateNum, reference.trim(), Number(c.due_micro));
      if (res.error) setError(res.error);
      else setOpen(false);
      router.refresh();
    });
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="min-w-[160px] font-semibold text-white">
          {c.name}
          {c.roles && <span className="ml-1 text-xs font-normal text-zinc-500">({c.roles})</span>}
        </span>
        <span className="text-zinc-400">atis: {c.owner_name ?? "Kont efase"}</span>
        <span className="font-bold tabular-nums text-citron-300">{usd}</span>
        <span className="text-zinc-300">{methodLabel} · <span className="tabular-nums">{c.phone ?? "pa gen telefòn"}</span></span>
        {!c.payable && (
          <span className="text-xs text-zinc-500">
            {c.due_micro < minMicro ? `Poko rive ${formatMicroUSD(minMicro)}` : "Manke telefòn oswa metòd"}
          </span>
        )}
      </div>
      {canPay && c.payable && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {!open ? (
            <button type="button" onClick={() => setOpen(true)}
              className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-400">
              Peye…
            </button>
          ) : (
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
              <button type="button" onClick={() => setOpen(false)} className="text-xs text-zinc-400 hover:text-white">Anile</button>
            </>
          )}
        </div>
      )}
      {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
    </li>
  );
}

export function CollaboratorStreamDues({ rows, canPay, minMicro }: { rows: CollaboratorStreamDue[]; canPay: boolean; minMicro: number }) {
  if (rows.length === 0) return <p className="py-4 text-center text-sm text-zinc-500">Pa gen kolaboratè pou peye pou streams.</p>;
  return <ul className="divide-y divide-zinc-800/70">{rows.map((c) => <Row key={c.key} c={c} canPay={canPay} minMicro={minMicro} />)}</ul>;
}
