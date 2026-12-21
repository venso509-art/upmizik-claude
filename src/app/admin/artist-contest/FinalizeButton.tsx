"use client";

import { useState, useTransition } from "react";
import { finalizeContestNow } from "./actions";

// Bouton admin: fèmen mwa ki fini yo kounye a, san tann travay otomatik la (chak èdtan)
export function FinalizeButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string>();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await finalizeContestNow();
            setMsg(r.error ?? (r.closed ? `${r.closed} antre fèmen.` : "Pa gen anyen pou fèmen kounye a."))
          })
        }
        className="rounded-lg border border-zinc-700 px-4 py-2 text-sm font-semibold text-white hover:border-zinc-500 disabled:opacity-60"
      >
        {pending ? "Tann..." : "Fèmen mwa ki fini yo kounye a"}
      </button>
      {msg && <span className="text-sm text-zinc-400">{msg}</span>}
    </div>
  );
}
