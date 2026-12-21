import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { SubscriptionReview, type AdminSubscription } from "@/components/admin/SubscriptionReview";

export const metadata: Metadata = { title: "Admin: Abònman | UpMizik" };

const TABS = [
  { status: "pending", label: "Ap tann" },
  { status: "active", label: "Aktif" },
  { status: "expired", label: "Fini" },
  { status: "rejected", label: "Rejte" },
] as const;

const PLAN_LABEL: Record<string, string> = {
  artist_starter: "Atis Starter",
  artist_pro_monthly: "Atis Pro",
  artist_pro_semi: "Atis Pro",
  artist_pro_annual: "Atis Pro",
};

type Row = {
  id: string;
  user_id: string;
  plan_code: string;
  status: AdminSubscription["status"];
  months: number;
  list_price_usd: number;
  discount_percent: number;
  amount_usd: number;
  amount_htg: number;
  method: "moncash" | "natcash" | null;
  transaction_ref: string | null;
  proof_path: string | null;
  source: AdminSubscription["source"];
  starts_at: string | null;
  expires_at: string | null;
  admin_note: string | null;
  created_at: string;
  user: { display_name: string } | { display_name: string }[] | null;
  plan: { grants_verified_badge: boolean } | { grants_verified_badge: boolean }[] | null;
};

// Peman plan yo (Starter / Pro): admin nan verifye prèv la anvan plan an aktive
export default async function AdminSubscriptionsPage(props: { searchParams: Promise<{ status?: string }> }) {
  const searchParams = await props.searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");
  if (!(await isAdmin(supabase, user.id))) redirect("/");

  // Abònman ki fini yo (ak badj plan anyèl la) mete ajou chak fwa paj la louvri
  await supabase.rpc("expire_subscriptions");

  const status = TABS.find((t) => t.status === searchParams.status)?.status ?? "pending";
  const [{ data, error }, ...counts] = await Promise.all([
    supabase
      .from("subscriptions")
      .select(
        "id, user_id, plan_code, status, months, list_price_usd, discount_percent, amount_usd, amount_htg, method, transaction_ref, proof_path, source, starts_at, expires_at, admin_note, created_at, user:profiles!subscriptions_user_id_fkey(display_name), plan:plans(grants_verified_badge)",
      )
      .eq("status", status)
      .order("created_at", { ascending: false })
      .limit(100)
      .returns<Row[]>(),
    ...TABS.map((t) => supabase.from("subscriptions").select("id", { count: "exact", head: true }).eq("status", t.status)),
  ]);

  const rows = data ?? [];
  const paths = rows.map((r) => r.proof_path).filter((p): p is string => !!p);
  const { data: signed } = paths.length ? await supabase.storage.from("donation-proofs").createSignedUrls(paths, 3600) : { data: [] };
  const urls = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const one = <T,>(v: T | T[] | null) => (Array.isArray(v) ? v[0] : v);

  const items: AdminSubscription[] = rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    name: one(r.user)?.display_name ?? "Atis",
    planLabel: PLAN_LABEL[r.plan_code] ?? r.plan_code,
    months: r.months,
    listPriceUsd: Number(r.list_price_usd),
    discountPercent: Number(r.discount_percent),
    amountUsd: Number(r.amount_usd),
    amountHtg: Number(r.amount_htg),
    method: r.method,
    transactionRef: r.transaction_ref,
    proofUrl: r.proof_path ? urls.get(r.proof_path) ?? null : null,
    source: r.source,
    status: r.status,
    startsAt: r.starts_at,
    expiresAt: r.expires_at,
    adminNote: r.admin_note,
    createdAt: r.created_at,
    badge: !!one(r.plan)?.grants_verified_badge,
  }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <AdminTabs />
      <h1 className="text-3xl font-bold tracking-tight text-white">Abònman</h1>
      <p className="mt-1 text-zinc-400">
        Verifye prèv peman an (montan, non, nimewo tranzaksyon) anvan w apwouve. Plan an aktive, epi badj verifye a parèt pou Pro 12 mwa.
      </p>

      <nav className="mt-6 flex flex-wrap gap-2">
        {TABS.map((t, i) => (
          <Link
            key={t.status}
            href={`/admin/abonman?status=${t.status}`}
            className={`rounded-full px-3 py-1.5 text-sm transition ${status === t.status ? "bg-white font-semibold text-zinc-950" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"}`}
          >
            {t.label} <span className="opacity-70">({counts[i].count ?? 0})</span>
          </Link>
        ))}
      </nav>

      {error ? (
        <p className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">Paj la pa ka chaje abònman yo: {error.message}</p>
      ) : (
        <div className="mt-6">
          <SubscriptionReview items={items} />
        </div>
      )}

      <p className="mt-10 text-sm text-zinc-500">
        Pou bay oswa retire badj verifye a alamen, sèvi ak bouton ✓ nan lis atis yo. Badj ou bay alamen pa janm retire otomatikman.
      </p>
    </div>
  );
}
