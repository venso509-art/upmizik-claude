"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { updatePayoutSettings } from "@/app/admin/actions";
import { parseUsdToMicro } from "@/lib/money";

export type SettingsValues = {
  ratePer1000: string; // USD per 1000 streams
  minSeconds: number;
  perDay: number;
  minWithdrawal: string; // USD
  budget: string; // USD
  paused: boolean;
};

const field = "mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white disabled:opacity-60";

// Payout settings. Only the finance admin can save; other admins see the values read-only.
export function PayoutSettingsForm({ initial, canEdit }: { initial: SettingsValues; canEdit: boolean }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ error?: boolean; text: string }>();

  function save(e: React.FormEvent) {
    e.preventDefault();
    const rate = parseUsdToMicro(v.ratePer1000);
    const minW = parseUsdToMicro(v.minWithdrawal);
    const budget = parseUsdToMicro(v.budget);
    if (rate === null || minW === null || budget === null) {
      setMessage({ error: true, text: "Tape montan yo an dola, egz: 3.20 oswa 100." });
      return;
    }
    const changes: string[] = [];
    if (v.ratePer1000 !== initial.ratePer1000) changes.push(`tarif: $${initial.ratePer1000} -> $${v.ratePer1000} pou 1000 (sèlman pou streams k ap vini yo)`);
    if (v.minSeconds !== initial.minSeconds) changes.push(`segonn minimòm: ${initial.minSeconds} -> ${v.minSeconds}`);
    if (v.perDay !== initial.perDay) changes.push(`streams pa jou: ${initial.perDay} -> ${v.perDay}`);
    if (v.minWithdrawal !== initial.minWithdrawal) changes.push(`retrè minimòm: $${initial.minWithdrawal} -> $${v.minWithdrawal}`);
    if (v.budget !== initial.budget) changes.push(`bidjè mwa a: $${initial.budget} -> $${v.budget}`);
    if (v.paused !== initial.paused) changes.push(v.paused ? "SISPANN tout retrè yo" : "Relanse retrè yo");
    if (changes.length === 0) {
      setMessage({ text: "Pa gen anyen ki chanje." });
      return;
    }
    if (!window.confirm(`Konfime chanjman sa yo?\n\n- ${changes.join("\n- ")}`)) return;
    setMessage(undefined);
    startTransition(async () => {
      const res = await updatePayoutSettings({
        ratePer1000Micro: rate,
        minSeconds: v.minSeconds,
        perDay: v.perDay,
        minWithdrawalMicro: minW,
        budgetMicro: budget,
        paused: v.paused,
      });
      if (res.error) setMessage({ error: true, text: res.error });
      else setMessage({ text: "Paramèt yo anrejistre." });
      router.refresh();
    });
  }

  const disabled = !canEdit || pending;
  return (
    <form onSubmit={save} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm text-zinc-400">
          Tarif (USD pou 1000 streams valid)
          <input className={field} inputMode="decimal" disabled={disabled} value={v.ratePer1000} onChange={(e) => setV({ ...v, ratePer1000: e.target.value })} />
          <span className="mt-1 block text-xs text-zinc-500">Pa janm retwoaktif: se pou streams apre chanjman an.</span>
        </label>
        <label className="text-sm text-zinc-400">
          Bidjè streams chak mwa (USD)
          <input className={field} inputMode="decimal" disabled={disabled} value={v.budget} onChange={(e) => setV({ ...v, budget: e.target.value })} />
          <span className="mt-1 block text-xs text-zinc-500">Si streams yo depase l, faktè a bese pou tout atis.</span>
        </label>
        <label className="text-sm text-zinc-400">
          Retrè minimòm (USD)
          <input className={field} inputMode="decimal" disabled={disabled} value={v.minWithdrawal} onChange={(e) => setV({ ...v, minWithdrawal: e.target.value })} />
        </label>
        <label className="text-sm text-zinc-400">
          Segonn minimòm pou yon stream
          <input className={field} type="number" min={5} max={600} disabled={disabled} value={v.minSeconds} onChange={(e) => setV({ ...v, minSeconds: Number(e.target.value) })} />
        </label>
        <label className="text-sm text-zinc-400">
          Streams valid pa koutè, pa chante, pa jou
          <input className={field} type="number" min={1} max={100} disabled={disabled} value={v.perDay} onChange={(e) => setV({ ...v, perDay: Number(e.target.value) })} />
        </label>
        <label className={`flex items-start gap-3 rounded-lg border p-3 text-sm ${v.paused ? "border-red-500/50 bg-red-500/10 text-red-200" : "border-zinc-800 text-zinc-300"}`}>
          <input type="checkbox" className="mt-1" disabled={disabled} checked={v.paused} onChange={(e) => setV({ ...v, paused: e.target.checked })} />
          <span>
            <span className="block font-semibold">Sispann tout retrè yo</span>
            <span className="text-xs opacity-80">Atis yo pa ka mande retrè, epi okenn retrè pa peye toutotan bwat sa a koche.</span>
          </span>
        </label>
      </div>
      {canEdit ? (
        <div className="flex items-center gap-3">
          <button type="submit" disabled={pending} className="rounded-lg bg-citron-400 px-5 py-2 text-sm font-bold text-zinc-950 transition hover:bg-citron-300 disabled:opacity-50">
            {pending ? "Ap anrejistre…" : "Anrejistre"}
          </button>
          {message && <p className={`text-sm ${message.error ? "text-red-300" : "text-emerald-300"}`}>{message.text}</p>}
        </div>
      ) : (
        <p className="text-xs text-zinc-500">Se sèlman finance admin nan (ak 2FA) ki ka chanje paramèt yo.</p>
      )}
    </form>
  );
}
