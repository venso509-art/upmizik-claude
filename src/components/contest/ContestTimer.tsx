"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/LangProvider";

// Kronomèt Artist Contest la: 4 ti disk vinil (jou, èdtan, minit, segonn).
// Bag sitwon an montre sa ki rete: segonn yo sou 1 minit, minit yo sou 1 èdtan,
// èdtan yo sou 1 jou, jou yo sou tout peryòd la (mwa a).
// Lè l rive 0, paj la rafrechi (konkou k ap kòmanse a / mwa ki vin apre a).
const R = 42;
const C = 2 * Math.PI * R;

function Dial({ value, max, label, sweep }: { value: number | null; max: number; label: string; sweep?: boolean }) {
  const frac = value === null ? 1 : Math.min(1, Math.max(0, value / max));
  // Pa anime lè bag la retounen plen (00 → 59)
  const wrap = value === max - 1;
  return (
    <div className="flex flex-col items-center">
      <div className="relative aspect-square w-full max-w-[7.5rem]">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
          <circle cx="50" cy="50" r="49" className="fill-zinc-950" />
          {[30, 33, 36].map((r) => (
            <circle key={r} cx="50" cy="50" r={r} className="fill-none stroke-zinc-800/70" strokeWidth="0.6" />
          ))}
          <circle cx="50" cy="50" r={R} className="fill-none stroke-zinc-800" strokeWidth="5" />
          <circle
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke="#FFD700"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - frac)}
            className={sweep && !wrap ? "transition-[stroke-dashoffset] duration-1000 ease-linear motion-reduce:transition-none" : ""}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center font-mono text-2xl font-bold tabular-nums text-white sm:text-4xl">
          {value === null ? "--" : String(value).padStart(2, "0")}
        </span>
      </div>
      <span className="mt-2 text-xs text-zinc-400 sm:text-sm">{label}</span>
    </div>
  );
}

export function ContestTimer({
  until,
  periodDays,
  label,
  endsText,
}: {
  until: string; // ISO (UTC)
  periodDays: number; // longè peryòd la, pou bag "Jou" a
  label: string;
  endsText: string;
}) {
  const { t } = useT();
  const router = useRouter();
  const [left, setLeft] = useState<number | null>(null);
  const refreshed = useRef(false);

  useEffect(() => {
    const end = new Date(until).getTime();
    const tick = () => {
      const ms = Math.max(0, end - Date.now());
      setLeft(ms);
      if (ms === 0 && !refreshed.current) {
        refreshed.current = true;
        setTimeout(() => router.refresh(), 1500);
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [until, router]);

  const s = left === null ? null : Math.floor(left / 1000);
  const days = s === null ? null : Math.floor(s / 86400);

  return (
    <section aria-label={label} className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 sm:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-semibold text-white">{label}</p>
        <p className="text-xs text-zinc-500">{endsText}</p>
      </div>
      <div role="timer" aria-live="off" className="mt-5 grid grid-cols-4 gap-3 sm:gap-6">
        <Dial value={days} max={Math.max(1, periodDays)} label={t("Jou")} />
        <Dial value={s === null ? null : Math.floor((s % 86400) / 3600)} max={24} label={t("Èdtan")} />
        <Dial value={s === null ? null : Math.floor((s % 3600) / 60)} max={60} label={t("Minit")} />
        <Dial value={s === null ? null : s % 60} max={60} label={t("Segonn")} sweep />
      </div>
    </section>
  );
}
