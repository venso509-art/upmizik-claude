"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { confirmStreamClose } from "@/app/admin/actions";

// Confirms a monthly stream close. The summary is shown again in the browser
// dialog because confirming moves money and cannot be undone.
export function ConfirmCloseButton({ month, label, summary }: { month: string; label: string; summary: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function confirm() {
    if (!window.confirm(`Konfime ${label}?\n\n${summary}\n\nApre sa, lajan an vin disponib pou atis yo. Sa pa ka anile.`)) return;
    setError(undefined);
    startTransition(async () => {
      const res = await confirmStreamClose(month);
      if (res.error) setError(res.error);
      router.refresh();
    });
  }

  return (
    <div className="text-right">
      <button
        type="button"
        onClick={confirm}
        disabled={pending}
        className="rounded-lg bg-citron-400 px-4 py-2 text-sm font-bold text-zinc-950 transition hover:bg-citron-300 disabled:opacity-50"
      >
        {pending ? "Ap konfime…" : "Konfime mwa a"}
      </button>
      {error && <p className="mt-1 text-xs text-red-300">{error}</p>}
    </div>
  );
}
