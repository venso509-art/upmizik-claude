"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reviewStreams } from "@/app/admin/actions";

export type FlaggedRow = {
  id: string;
  validated_at: string;
  song_title: string;
  artist_name: string;
  listener_name: string;
  flags: string[];
};

const FLAG_LABEL: Record<string, string> = {
  listener_volume: "Twòp streams jodi a (40+)",
  shared_ip: "Plizyè kont sou menm IP",
  burst: "Rafal sou menm aparèy",
  loop: "Kòmanse/kanpe plizyè fwa",
  bot_timing: "Ritm robo",
  song_spike: "Chante a monte twò vit",
  review_expired: "30 jou pase san revizyon",
};

// Streams under review: the finance admin selects some and approves or rejects them.
// Plain admins see the same list without the checkboxes.
export function FlaggedReview({ rows, canReview }: { rows: FlaggedRow[]; canReview: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ error?: boolean; text: string }>();

  if (rows.length === 0) return <p className="py-4 text-center text-sm text-zinc-500">Pa gen stream an revizyon.</p>;

  const allChecked = selected.size === rows.length;
  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function run(action: "approve" | "reject") {
    const ids = Array.from(selected);
    const verb = action === "approve" ? "Valide" : "Rejte";
    const effect = action === "approve" ? "Yo pral peye atis yo." : "Yo p ap janm peye.";
    if (!window.confirm(`${verb} ${ids.length} stream? ${effect}`)) return;
    setMessage(undefined);
    startTransition(async () => {
      const res = await reviewStreams(ids, action, note.trim() || undefined);
      if (res.error) setMessage({ error: true, text: res.error });
      else {
        setMessage({ text: `${res.count ?? 0} stream ${action === "approve" ? "valide" : "rejte"}.` });
        setSelected(new Set());
        setNote("");
      }
      router.refresh();
    });
  }

  return (
    <div>
      {canReview && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            placeholder="Nòt (opsyonèl, ap ale nan jounal odit la)"
            className="min-w-[220px] flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white placeholder:text-zinc-600"
          />
          <button
            type="button"
            disabled={pending || selected.size === 0}
            onClick={() => run("approve")}
            className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-bold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-40"
          >
            Valide ({selected.size})
          </button>
          <button
            type="button"
            disabled={pending || selected.size === 0}
            onClick={() => run("reject")}
            className="rounded-lg border border-red-900/70 px-4 py-2 text-sm font-semibold text-red-300 transition hover:bg-red-600 hover:text-white disabled:opacity-40"
          >
            Rejte ({selected.size})
          </button>
        </div>
      )}
      {message && <p className={`mb-3 text-sm ${message.error ? "text-red-300" : "text-emerald-300"}`}>{message.text}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-zinc-500">
            <tr className="border-b border-zinc-800">
              {canReview && (
                <th className="w-8 py-2 pr-2">
                  <input
                    type="checkbox"
                    aria-label="Chwazi tout"
                    checked={allChecked}
                    onChange={() => setSelected(allChecked ? new Set() : new Set(rows.map((r) => r.id)))}
                  />
                </th>
              )}
              <th className="py-2 pr-3 font-medium">Lè</th>
              <th className="py-2 pr-3 font-medium">Chante</th>
              <th className="py-2 pr-3 font-medium">Koutè</th>
              <th className="py-2 font-medium">Rezon</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/70">
            {rows.map((f) => (
              <tr key={f.id} className={selected.has(f.id) ? "bg-zinc-800/40" : undefined}>
                {canReview && (
                  <td className="py-2.5 pr-2">
                    <input type="checkbox" aria-label="Chwazi" checked={selected.has(f.id)} onChange={() => toggle(f.id)} />
                  </td>
                )}
                <td className="whitespace-nowrap py-2.5 pr-3 text-zinc-400">
                  {new Date(f.validated_at).toLocaleString("fr-HT", { dateStyle: "short", timeStyle: "short", timeZone: "America/Port-au-Prince" })}
                </td>
                <td className="py-2.5 pr-3">
                  <span className="block font-semibold text-white">{f.song_title}</span>
                  <span className="text-xs text-zinc-500">{f.artist_name}</span>
                </td>
                <td className="py-2.5 pr-3 text-zinc-300">{f.listener_name}</td>
                <td className="py-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {f.flags.map((fl) => (
                      <span key={fl} className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-200 ring-1 ring-amber-500/30">
                        {FLAG_LABEL[fl] ?? fl}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
