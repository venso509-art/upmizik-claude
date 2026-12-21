import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { CreditShop } from "@/components/credits/CreditShop";
import { formatHTG } from "@/lib/donations";
import { formatCredits } from "@/lib/credits";
import { getT } from "@/lib/i18n/server";
import { tk } from "@/lib/i18n/core";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t("Kredi")} | UpMizik`, description: t("Achte kredi pou voye kado bay atis yo nan live yo.") };
}

type Purchase = { id: string; credits: number; amount_htg: number; method: string; status: "pending" | "verified" | "rejected"; admin_note: string | null; created_at: string };
type Tx = { id: string; delta: number; balance_after: number; kind: string; note: string | null; created_at: string };

const STATUS = {
  pending: { label: tk("Ap tann validasyon"), cls: "text-amber-300" },
  verified: { label: tk("Kredi yo antre"), cls: "text-emerald-300" },
  rejected: { label: tk("Pa valide"), cls: "text-red-300" },
} as const;

const when = (iso: string) => new Date(iso).toLocaleString("fr-HT", { dateStyle: "short", timeStyle: "short", timeZone: "America/Port-au-Prince" });

// Paj kredi: bous moun nan, achte kredi (MonCash/NatCash), ak istwa yo. Koutè ak atis gen menm paj la.
export default async function CreditsPage() {
  const t = await getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-5xl">🪙</p>
        <h1 className="mt-4 text-3xl font-extrabold text-white">{t("Kredi UpMizik")}</h1>
        <p className="mt-2 text-zinc-400">{t("Achte kredi pou voye kado bay atis yo pandan live yo.")}</p>
        <Link href="/konekte" className="btn-primary mt-6 inline-block rounded-full px-6 py-3">
          {t("Konekte pou achte kredi")}
        </Link>
      </div>
    );
  }

  const [{ data: wallet }, { data: settingsRow }, { data: purchases }, { data: txs }] = await Promise.all([
    supabase.from("credit_wallets").select("balance").eq("user_id", user.id).maybeSingle(),
    supabase.from("settings").select("credit_htg").eq("id", true).maybeSingle(),
    supabase
      .from("credit_purchases")
      .select("id, credits, amount_htg, method, status, admin_note, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(10)
      .returns<Purchase[]>(),
    supabase.from("credit_transactions").select("id, delta, balance_after, kind, note, created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(20).returns<Tx[]>(),
  ]);
  const balance = wallet?.balance ?? 0;
  const creditHtg = Number(settingsRow?.credit_htg ?? 1);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-sm font-medium uppercase tracking-widest text-citron-300">{t("Kado live")}</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">{t("Kredi mwen")}</h1>

      {/* Bous la */}
      <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-citron-400/40 bg-gradient-to-br from-citron-400/15 via-amber-500/10 to-transparent p-6">
        <div>
          <p className="text-sm text-zinc-300">{t("Balans ou")}</p>
          <p className="text-4xl font-black text-white tabular-nums">{balance.toLocaleString("fr-HT")}</p>
          <p className="text-sm text-zinc-400">kredi · 1 kredi = {formatHTG(creditHtg)}</p>
        </div>
        <p className="max-w-xs text-sm text-zinc-300">{t("Voye kado bay atis ou renmen yo pandan live yo: Woz, Lyon, Avyon, Diaman…")}</p>
      </section>

      <section className="mt-8 rounded-3xl border border-zinc-800 bg-zinc-900/40 p-5 sm:p-6">
        <h2 className="mb-5 text-xl font-bold text-white">{t("Achte kredi")}</h2>
        <CreditShop creditHtg={creditHtg} />
      </section>

      {(purchases ?? []).length > 0 && (
        <section className="mt-8">
          <h2 className="text-lg font-bold text-white">{t("Acha mwen yo")}</h2>
          <ul className="mt-3 space-y-2">
            {(purchases ?? []).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/50 px-4 py-3 text-sm">
                <span className="text-white">
                  🪙 {formatCredits(p.credits)} · {formatHTG(Number(p.amount_htg))}
                </span>
                <span className={STATUS[p.status].cls}>{t(STATUS[p.status].label)}</span>
                <span className="w-full text-xs text-zinc-500">
                  {when(p.created_at)}
                  {p.status === "rejected" && p.admin_note ? ` · Rezon: ${p.admin_note}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(txs ?? []).length > 0 && (
        <section className="mt-8">
          <h2 className="text-lg font-bold text-white">{t("Istwa kredi")}</h2>
          <ul className="mt-3 divide-y divide-zinc-800/70 rounded-xl border border-zinc-800 bg-zinc-900/40">
            {(txs ?? []).map((tx) => (
              <li key={tx.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="block truncate text-zinc-200">{tx.kind === "topup" ? t("Acha kredi") : tx.kind === "gift" ? `${t("Kado")}: ${tx.note ?? ""}` : (tx.note ?? tx.kind)}</span>
                  <span className="text-xs text-zinc-500">{when(tx.created_at)}</span>
                </span>
                <span className={`shrink-0 font-semibold tabular-nums ${tx.delta > 0 ? "text-emerald-300" : "text-zinc-300"}`}>
                  {tx.delta > 0 ? "+" : ""}
                  {tx.delta.toLocaleString("fr-HT")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
