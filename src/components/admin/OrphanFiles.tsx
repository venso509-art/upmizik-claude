"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cleanOrphanFiles } from "@/app/admin/actions";

function formatBytes(n: number) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

// Fichye ki rete de kont ki efase: admin nan wè konbyen, epi li netwaye yo yon sèl kou
export function OrphanFiles({ count, bytes, error }: { count: number; bytes: number; error: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<string>();

  if (error) {
    return (
      <p className="rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
        {error.includes("admin_orphan_files") ? "Fonksyon an poko pare (migration 025)." : `Fichye yo pa ka chaje: ${error}`}
      </p>
    );
  }

  function clean() {
    if (!window.confirm(`Efase ${count} fichye nèt? Sa pa ka anile.`)) return;
    setResult(undefined);
    startTransition(async () => {
      const res = await cleanOrphanFiles();
      if (res.error) setResult(res.error);
      else setResult(`${res.removed ?? 0} fichye efase${res.failed ? `, ${res.failed} pa pase` : ""}.`);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-zinc-300">
        {count === 0 ? (
          "Pa gen fichye pou netwaye."
        ) : (
          <>
            <span className="font-bold text-white">{count.toLocaleString("fr-HT")}</span> fichye · {formatBytes(bytes)}
            {count >= 1000 && <span className="text-zinc-500"> (1000 pa 1000)</span>}
          </>
        )}
        {result && <span className="mt-1 block text-xs text-zinc-400">{result}</span>}
      </p>
      {count > 0 && (
        <button
          type="button"
          onClick={clean}
          disabled={pending}
          className="rounded-lg border border-red-900/70 px-4 py-2 text-sm font-semibold text-red-300 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
        >
          {pending ? "Ap netwaye…" : "Netwaye yo"}
        </button>
      )}
    </div>
  );
}
