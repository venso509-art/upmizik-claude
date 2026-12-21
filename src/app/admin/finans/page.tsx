import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { PayoutSettingsForm } from "@/components/admin/PayoutSettingsForm";
import { WithdrawalQueue, type WithdrawalAdminRow } from "@/components/admin/WithdrawalQueue";
import { CollaboratorStreamDues, type CollaboratorStreamDue } from "@/components/admin/CollaboratorStreamDues";
import { PayDay, type PayDaySummary } from "@/components/admin/PayDay";
import { formatMicroUSD, microToUsdInput } from "@/lib/money";

export const metadata: Metadata = { title: "Admin: Finans | UpMizik" };
export const dynamic = "force-dynamic";

type AuditRow = { id: string; created_at: string; actor_name: string | null; action: string; details: Record<string, unknown> };

const ACTION_LABEL: Record<string, string> = {
  "payout_settings.updated": "Paramèt chanje",
  "streams.approved": "Streams valide",
  "streams.rejected": "Streams rejte",
  "streams.review_expired": "Streams rejte otomatik (30 jou)",
  "stream_close.confirmed": "Mwa konfime",
  "withdrawal.requested": "Demann retrè",
  "withdrawal.approved": "Retrè apwouve",
  "withdrawal.rejected": "Retrè rejte",
  "withdrawal.failed": "Retrè pa pase",
  "withdrawal.paid": "Retrè peye",
  "withdrawal.collaborator_paid": "Kolaboratè peye",
};

const SETTING_LABEL: Record<string, string> = {
  rate_micro: "Tarif",
  stream_min_seconds: "Segonn minimòm",
  streams_per_listener_day: "Streams pa jou",
  min_withdrawal_micro: "Retrè minimòm",
  monthly_stream_budget_micro: "Bidjè",
  payouts_paused: "Retrè sispann",
};

function settingValue(key: string, value: unknown): string {
  if (value === null || value === undefined) return "-";
  if (key === "rate_micro") return `${formatMicroUSD(Number(value) * 1000)} / 1000`;
  if (key.endsWith("_micro")) return formatMicroUSD(Number(value));
  if (typeof value === "boolean") return value ? "wi" : "non";
  return String(value);
}

function describe(row: AuditRow): string {
  const d = row.details ?? {};
  if (row.action === "payout_settings.updated") {
    const before = (d.before ?? {}) as Record<string, unknown>;
    const after = (d.after ?? {}) as Record<string, unknown>;
    const parts = Object.keys(after)
      .filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
      .map((k) => `${SETTING_LABEL[k] ?? k}: ${settingValue(k, before[k])} -> ${settingValue(k, after[k])}`);
    return parts.join(" · ");
  }
  if (row.action.startsWith("streams.")) return `${d.count ?? 0} stream${d.note ? ` · "${d.note}"` : ""}`;
  if (row.action.startsWith("withdrawal."))
    return [
      d.name ? String(d.name) : "",
      formatMicroUSD(Number(d.amount_micro ?? 0)),
      d.amount_htg ? `${d.amount_htg} HTG a ${d.htg_per_usd}` : "",
      d.reference ? `ref ${d.reference}` : "",
      d.note ? `"${d.note}"` : "",
    ].filter(Boolean).join(" · ");
  if (row.action === "stream_close.confirmed")
    return `${String(d.month ?? "").slice(0, 7)} · dwe ${formatMicroUSD(Number(d.owed_micro ?? 0))} · peye ${formatMicroUSD(Number(d.paid_micro ?? 0))}`;
  return "";
}

export default async function AdminFinancePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");
  if (!(await isAdmin(supabase, user.id))) redirect("/");

  const [settingsRes, rateRes, roleRes, auditRes] = await Promise.all([
    supabase
      .from("payout_settings")
      .select("stream_min_seconds, streams_per_listener_day, min_withdrawal_micro, monthly_stream_budget_micro, payouts_paused")
      .single(),
    supabase.from("stream_rates").select("rate_micro").lte("effective_from", new Date().toISOString())
      .order("effective_from", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
    supabase.rpc("is_finance_admin"),
    supabase.rpc("admin_finance_audit", { p_limit: 100 }),
  ]);
  const [withdrawalsRes, duesRes, summaryRes] = await Promise.all([
    supabase.rpc("admin_withdrawals", { p_limit: 100 }),
    supabase.rpc("admin_collaborator_stream_dues"),
    supabase.rpc("admin_payout_day_summary"),
  ]);
  const dues = (duesRes.data ?? []) as CollaboratorStreamDue[];
  const withdrawals = (withdrawalsRes.data ?? []) as WithdrawalAdminRow[];
  const openCount = withdrawals.filter((w) => w.status === "pending" || w.status === "approved").length;

  const s = settingsRes.data;
  const canEdit = roleRes.data === true;
  const audit = (auditRes.data ?? []) as AuditRow[];

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <AdminTabs />
      <h1 className="text-3xl font-extrabold tracking-tight text-white">Finans</h1>
      <p className="mt-1 text-zinc-400">Paramèt lajan streams yo ak retrè yo. Chak chanjman anrejistre nan jounal la.</p>

      <PayDay summary={(summaryRes.data ?? null) as PayDaySummary | null} canPay={canEdit}>
      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-bold text-white">Retrè USD {openCount > 0 && <span className="text-citron-300">({openCount} louvri)</span>}</h2>
        <p className="mt-0.5 text-sm text-zinc-500">
          Apwouve demann lan, voye lajan an sou MonCash/NatCash, epi make l peye ak to HTG jou a ak referans lan. Si w rejte oswa si l pa pase, lajan an retounen sou balans atis la.
        </p>
        <div className="mt-5">
          {withdrawalsRes.error ? (
            <p className="text-sm text-red-300">
              {withdrawalsRes.error.message.includes("admin_withdrawals") ? "Fonksyon an poko pare (migration 033)." : withdrawalsRes.error.message}
            </p>
          ) : (
            <WithdrawalQueue rows={withdrawals} canAct={canEdit} />
          )}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-bold text-white">Kolaboratè pou peye (streams)</h2>
        <p className="mt-0.5 text-sm text-zinc-500">
          Pa kolaboratè yo (beatmaker, pwodiktè…) nan lajan streams mwa ki konfime yo. Yon moun parèt yon sèl fwa menm si l nan plizyè chante. Minimòm: menm jan ak atis yo.
        </p>
        <div className="mt-5">
          {duesRes.error ? (
            <p className="text-sm text-red-300">
              {duesRes.error.message.includes("admin_collaborator_stream_dues") ? "Fonksyon an poko pare (migration 034)." : duesRes.error.message}
            </p>
          ) : (
            <CollaboratorStreamDues rows={dues} canPay={canEdit} minMicro={Number(s?.min_withdrawal_micro ?? 20000000)} />
          )}
        </div>
      </section>
      </PayDay>

      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-bold text-white">Ekspòte (CSV)</h2>
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          <a href="/admin/finans/csv?type=withdrawals" className="rounded-lg border border-zinc-700 px-4 py-2 text-zinc-200 transition hover:border-zinc-500">Retrè USD yo</a>
          <a href="/admin/finans/csv?type=closes" className="rounded-lg border border-zinc-700 px-4 py-2 text-zinc-200 transition hover:border-zinc-500">Fèmen mwa yo</a>
          <a href="/admin/finans/csv?type=collaborators" className="rounded-lg border border-zinc-700 px-4 py-2 text-zinc-200 transition hover:border-zinc-500">Kolaboratè yo</a>
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-bold text-white">Paramèt</h2>
        <div className="mt-5">
          {!s ? (
            <p className="text-sm text-red-300">Paramèt yo pa chaje: {settingsRes.error?.message}</p>
          ) : (
            <PayoutSettingsForm
              canEdit={canEdit}
              initial={{
                ratePer1000: microToUsdInput(Number(rateRes.data?.rate_micro ?? 0) * 1000),
                minSeconds: s.stream_min_seconds,
                perDay: s.streams_per_listener_day,
                minWithdrawal: microToUsdInput(s.min_withdrawal_micro),
                budget: microToUsdInput(s.monthly_stream_budget_micro),
                paused: s.payouts_paused,
              }}
            />
          )}
        </div>
      </section>

      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <h2 className="text-lg font-bold text-white">Jounal lajan</h2>
        <p className="mt-0.5 text-sm text-zinc-500">Paramèt, revizyon streams, fèmen mwa ak retrè. Pèsonn pa ka efase liy yo.</p>
        <div className="mt-5">
          {auditRes.error ? (
            <p className="text-sm text-red-300">
              {auditRes.error.message.includes("admin_finance_audit") ? "Fonksyon an poko pare (migration 032)." : auditRes.error.message}
            </p>
          ) : audit.length === 0 ? (
            <p className="py-4 text-center text-sm text-zinc-500">Poko gen anyen nan jounal la.</p>
          ) : (
            <ul className="divide-y divide-zinc-800/70 text-sm">
              {audit.map((a) => (
                <li key={a.id} className="flex flex-wrap gap-x-4 gap-y-1 py-2.5">
                  <span className="w-32 shrink-0 text-zinc-500">
                    {new Date(a.created_at).toLocaleString("fr-HT", { dateStyle: "short", timeStyle: "short", timeZone: "America/Port-au-Prince" })}
                  </span>
                  <span className="w-48 shrink-0 font-semibold text-white">{ACTION_LABEL[a.action] ?? a.action}</span>
                  <span className="min-w-0 flex-1 text-zinc-300">{describe(a)}</span>
                  <span className="text-zinc-500">{a.actor_name ?? "Sistèm"}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
