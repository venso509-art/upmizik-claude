import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { PlanCards, type Viewer } from "@/components/plans/PlanCards";
import { isActiveUntil, loadQuotes } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: `${t("Plan yo")} | UpMizik`,
    description: t("Koute gratis. Pibliye mizik ou ak Atis Starter oswa Atis Pro."),
  };
}

export default async function PlansPage() {
  const t = await getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  const [quotes, profileRes, pendingRes] = await Promise.all([
    loadQuotes(supabase),
    user ? supabase.from("profiles").select("role, status, plan_until, pro_until").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    user
      ? supabase.from("subscriptions").select("id", { count: "exact", head: true }).eq("user_id", user.id).eq("status", "pending")
      : Promise.resolve({ count: 0 }),
  ]);
  const profile = profileRes.data as { role: string; status: string; plan_until: string | null; pro_until: string | null } | null;

  const viewer: Viewer = !user
    ? { kind: "guest" }
    : profile?.role !== "artist"
      ? { kind: "listener" }
      : profile.status !== "approved"
        ? { kind: "artist_pending" }
        : {
            kind: "artist",
            starterActive: isActiveUntil(profile.plan_until),
            proActive: isActiveUntil(profile.pro_until),
            pendingPayment: (pendingRes.count ?? 0) > 0,
          };

  return (
    <div className="mx-auto max-w-6xl px-4 py-14 md:py-20">
      <header className="mx-auto max-w-2xl text-center">
        <h1 className="text-balance text-4xl font-bold tracking-tight text-white sm:text-5xl">{t("Chwazi plan ou sou UpMizik")}</h1>
        <p className="mt-4 text-lg text-zinc-400">{t("Pouvwa a nan men w pou bati demen mizik nou an. Yon plan pou chak bezwen.")}</p>
      </header>

      <div className="mt-14">
        <PlanCards quotes={quotes} viewer={viewer} />
      </div>

      <div className="mx-auto mt-14 grid max-w-4xl gap-8 text-sm text-zinc-400 sm:grid-cols-3">
        <div>
          <p className="font-semibold text-white">{t("Peman lokal")}</p>
          <p className="mt-1">{t("Peye ak MonCash oswa NatCash. Ekip UpMizik la valide chak peman alamen.")}</p>
        </div>
        <div>
          <p className="font-semibold text-white">{t("Pa gen renouvèlman otomatik")}</p>
          <p className="mt-1">{t("Ou peye pou peryòd ou chwazi a sèlman. Renouvle l lè w vle nan Espas atis ou.")}</p>
        </div>
        <div>
          <p className="font-semibold text-white">{t("85% pou atis la")}</p>
          <p className="mt-1">{t("Sou chak don ak chak kado, atis la touche 85%. UpMizik kenbe 15% pou fè platfòm nan mache.")}</p>
        </div>
      </div>
    </div>
  );
}
