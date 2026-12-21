import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getLang, getT } from "@/lib/i18n/server";
import { locale, tk } from "@/lib/i18n/core";
import { DashboardTabs } from "@/components/dashboard/DashboardTabs";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { ProBadge } from "@/components/pro/ProBadge";
import { formatHTG } from "@/lib/donations";
import { isActiveUntil, usd } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getT())("Plan mwen")} | UpMizik` };
}

type Sub = {
  id: string;
  plan_code: string;
  status: "pending" | "active" | "rejected" | "canceled" | "expired";
  months: number;
  amount_usd: number;
  amount_htg: number;
  method: string | null;
  starts_at: string | null;
  expires_at: string | null;
  admin_note: string | null;
  created_at: string;
};

const PLAN_NAME: Record<string, string> = {
  artist_starter: tk("Atis Starter"),
  artist_pro_monthly: tk("Atis Pro"),
  artist_pro_semi: tk("Atis Pro"),
  artist_pro_annual: tk("Atis Pro"),
};

const STATUS: Record<Sub["status"], { label: string; cls: string }> = {
  pending: { label: tk("Ap tann validasyon"), cls: "text-amber-300" },
  active: { label: tk("Aktif"), cls: "text-emerald-300" },
  rejected: { label: tk("Rejte"), cls: "text-red-300" },
  canceled: { label: tk("Anile"), cls: "text-zinc-400" },
  expired: { label: tk("Fini"), cls: "text-zinc-500" },
};

export default async function MyPlanPage() {
  const t = await getT();
  const lang = await getLang();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");

  const [{ data: profile }, { data: subs }] = await Promise.all([
    supabase.from("profiles").select("role, status, plan_until, pro_until, is_verified, verified_source").eq("id", user.id).maybeSingle(),
    supabase
      .from("subscriptions")
      .select("id, plan_code, status, months, amount_usd, amount_htg, method, starts_at, expires_at, admin_note, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30)
      .returns<Sub[]>(),
  ]);
  if (profile?.role !== "artist") redirect("/plan");

  const date = (iso: string) => new Date(iso).toLocaleDateString(locale(lang), { day: "numeric", month: "long", year: "numeric" });
  const proActive = isActiveUntil(profile.pro_until);
  const planActive = isActiveUntil(profile.plan_until);
  const pending = (subs ?? []).find((s) => s.status === "pending");
  const daysLeft = profile.plan_until ? Math.ceil((new Date(profile.plan_until).getTime() - Date.now()) / 86400000) : 0;
  const ending = planActive && daysLeft <= 30;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <DashboardTabs />
      <h1 className="text-3xl font-bold tracking-tight text-white">{t("Plan mwen")}</h1>

      {/* ===== PLAN AKTYÈL LA ===== */}
      <section className="mt-6 rounded-2xl bg-zinc-900 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm text-zinc-400">{t("Plan aktyèl")}</p>
            <p className="mt-1 flex items-center gap-2 text-2xl font-bold text-white">
              {proActive ? t("Atis Pro") : planActive ? t("Atis Starter") : t("Pa gen plan aktif")}
              {proActive && <ProBadge size="md" />}
            </p>
            {planActive ? (
              <p className={`mt-1 text-sm ${ending ? "text-amber-300" : "text-zinc-400"}`}>
                {t("Aktif jiska {date}", { date: date(proActive ? profile.pro_until! : profile.plan_until!) })}
                {ending && <> · {t("{n} jou ki rete", { n: daysLeft })}</>}
              </p>
            ) : (
              <p className="mt-1 text-sm text-red-300">{t("Ou pa ka pibliye nouvo chante toutotan ou pa chwazi yon plan.")}</p>
            )}
            {proActive && profile.plan_until && profile.pro_until && new Date(profile.plan_until) > new Date(profile.pro_until) && (
              <p className="mt-1 text-sm text-zinc-500">{t("Apre Pro a, Starter ou rete aktif jiska {date}.", { date: date(profile.plan_until) })}</p>
            )}
          </div>
          <Link href="/plan" className="btn-primary rounded-full px-5 py-2.5 text-sm">
            {planActive ? t("Pwolonje oswa chanje plan") : t("Chwazi yon plan")}
          </Link>
        </div>

        <div className="mt-6 grid gap-4 border-t border-zinc-800 pt-6 sm:grid-cols-2">
          <div>
            <p className="text-sm text-zinc-400">{t("Badj verifye")}</p>
            {profile.is_verified ? (
              <p className="mt-1 flex items-center gap-1.5 font-semibold text-white">
                <VerifiedBadge className="!ml-0" />
                {profile.verified_source === "annual_plan" ? t("Aktif ak plan Pro 12 mwa a") : t("Bay pa ekip UpMizik la")}
              </p>
            ) : (
              <p className="mt-1 text-sm text-zinc-300">{t("Pran Pro 12 mwa pou w jwenn badj verifye a.")}</p>
            )}
          </div>
          <div>
            <p className="text-sm text-zinc-400">{t("Peman k ap tann")}</p>
            <p className="mt-1 text-sm text-zinc-300">
              {pending
                ? t("{plan} · {months} mwa · {amount}: ekip la ap verifye l.", { plan: t(PLAN_NAME[pending.plan_code] ?? pending.plan_code), months: pending.months, amount: usd(Number(pending.amount_usd)) })
                : t("Okenn")}
            </p>
          </div>
        </div>
      </section>

      {/* ===== ISTORIK ===== */}
      <section className="mt-8">
        <h2 className="text-lg font-bold text-white">{t("Istorik peman")}</h2>
        {(subs ?? []).length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">{t("Poko gen peman.")}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr className="border-b border-zinc-800">
                  <th className="py-2 pr-3 font-medium">{t("Dat")}</th>
                  <th className="py-2 pr-3 font-medium">{t("Plan")}</th>
                  <th className="py-2 pr-3 font-medium">{t("Montan")}</th>
                  <th className="py-2 pr-3 font-medium">{t("Peryòd")}</th>
                  <th className="py-2 font-medium">{t("Eta")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {(subs ?? []).map((s) => (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap py-3 pr-3 text-zinc-400">{date(s.created_at)}</td>
                    <td className="py-3 pr-3 text-white">
                      {t(PLAN_NAME[s.plan_code] ?? s.plan_code)} · {t("{n} mwa", { n: s.months })}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3 tabular-nums text-zinc-300">
                      {usd(Number(s.amount_usd))} <span className="text-zinc-500">({formatHTG(Number(s.amount_htg))})</span>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3 text-zinc-400">
                      {s.starts_at && s.expires_at ? `${date(s.starts_at)} → ${date(s.expires_at)}` : "—"}
                    </td>
                    <td className="py-3">
                      <span className={STATUS[s.status].cls}>{t(STATUS[s.status].label)}</span>
                      {s.status === "rejected" && s.admin_note && <span className="block text-xs text-zinc-500">{s.admin_note}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
