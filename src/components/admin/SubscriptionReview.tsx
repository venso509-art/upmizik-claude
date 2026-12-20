"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { decideSubscription } from "@/app/plan/actions";
import { DONATION_METHODS, formatHTG, formatUSD } from "@/lib/donations";

export type AdminSubscription = {
  id: string;
  userId: string;
  name: string;
  planLabel: string;
  months: number;
  listPriceUsd: number;
  discountPercent: number;
  amountUsd: number;
  amountHtg: number;
  method: "moncash" | "natcash" | null;
  transactionRef: string | null;
  proofUrl: string | null;
  source: "checkout" | "artist_signup" | "admin";
  status: "pending" | "active" | "rejected" | "canceled" | "expired";
  startsAt: string | null;
  expiresAt: string | null;
  adminNote: string | null;
  createdAt: string;
  badge: boolean;
};

const date = (iso: string) => new Date(iso).toLocaleString("fr-HT", { dateStyle: "medium", timeStyle: "short" });
const day = (iso: string) => new Date(iso).toLocaleDateString("fr-HT", { dateStyle: "medium" });

export function SubscriptionReview({ items }: { items: AdminSubscription[] }) {
  if (items.length === 0) {
    return <p className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-zinc-400">Pa gen anyen isit la pou kounye a.</p>;
  }
  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {items.map((s) => (
        <Card key={s.id} s={s} />
      ))}
    </ul>
  );
}

function Card({ s }: { s: AdminSubscription }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function act(action: "approve" | "reject") {
    const msg =
      action === "approve"
        ? `Apwouve peman an? ${s.name} ap jwenn ${s.planLabel} pou ${s.months} mwa${s.badge ? " + badj verifye" : ""}.`
        : `Rejte peman ${s.name}?`;
    if (!confirm(msg)) return;
    setError(undefined);
    start(async () => {
      const res = await decideSubscription(s.id, action, note);
      if (res.error) setError(res.error);
    });
  }

  return (
    <li className="flex gap-4 rounded-xl bg-zinc-900 p-4">
      {s.proofUrl ? (
        <a href={s.proofUrl} target="_blank" rel="noopener noreferrer" className="block h-36 w-28 shrink-0 overflow-hidden rounded-lg bg-zinc-950" title="Wè prèv la">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={s.proofUrl} alt="Prèv peman" className="h-full w-full object-cover" />
        </a>
      ) : (
        <span className="flex h-36 w-28 shrink-0 items-center justify-center rounded-lg bg-zinc-950 text-center text-xs text-zinc-500">Pa gen foto</span>
      )}
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <Link href={`/atis/${s.userId}`} className="block truncate font-bold text-white hover:underline">
          {s.name}
        </Link>
        <p className="font-semibold text-citron-400">
          {s.planLabel} · {s.months} mwa{s.badge ? " · badj ✓" : ""}
        </p>
        <p className="text-zinc-300">
          {s.discountPercent > 0 && <span className="mr-1 text-zinc-500 line-through">{formatUSD(s.listPriceUsd)}</span>}
          {formatUSD(s.amountUsd)} = <span className="font-semibold text-white">{formatHTG(s.amountHtg)}</span>
          {s.method && <> · {DONATION_METHODS[s.method].label}</>}
        </p>
        {s.transactionRef && <p className="truncate text-zinc-400">Tranzaksyon: {s.transactionRef}</p>}
        <p className="text-xs text-zinc-500">
          Voye {date(s.createdAt)}
          {s.source === "artist_signup" && " · enskripsyon atis"}
        </p>
        {s.startsAt && s.expiresAt && (
          <p className="text-xs text-zinc-500">
            {day(s.startsAt)} → {day(s.expiresAt)}
          </p>
        )}
        {s.adminNote && <p className="rounded bg-zinc-950 px-2 py-1 text-xs text-zinc-400">Nòt: {s.adminNote}</p>}

        {s.status === "pending" && (
          <>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              placeholder="Mesaj pou atis la (obligatwa si w rejte)"
              className="mt-2 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-zinc-500"
            />
            <div className="flex flex-wrap gap-2 pt-1">
              <button type="button" disabled={pending} onClick={() => act("approve")} className="rounded-full bg-emerald-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60">
                {pending ? "…" : "Apwouve"}
              </button>
              <button type="button" disabled={pending} onClick={() => act("reject")} className="rounded-full bg-zinc-800 px-4 py-1.5 text-sm font-semibold text-red-300 hover:bg-zinc-700 disabled:opacity-60">
                {pending ? "…" : "Rejte"}
              </button>
            </div>
          </>
        )}
        {error && <p className="text-xs text-red-300">{error}</p>}
      </div>
    </li>
  );
}
