import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthCard } from "@/components/auth/ui";
import { SignupForm } from "@/components/auth/SignupForm";
import { getT } from "@/lib/i18n/server";
import { isArtistPlan, loadQuotes } from "@/lib/plans";

export function generateMetadata(): Metadata {
  return { title: `${getT()("Enskri")} | UpMizik` };
}

export default async function SignupPage({ searchParams }: { searchParams: { wol?: string; ref?: string; plan?: string } }) {
  const t = getT();
  const chosenPlan = isArtistPlan(searchParams.plan) ? searchParams.plan : null;
  const wantsArtist = searchParams.wol === "atis" || !!chosenPlan;
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  // Deja konekte: yon koutè ki vle vin atis ale ranpli rès kondisyon yo
  // (lyen ?ref= yon manm: pseudo a swiv li sou /vin-atis)
  if (user) {
    const ref = searchParams.ref?.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
    const plan = chosenPlan ? `plan=${chosenPlan}` : "";
    redirect(ref ? `/vin-atis?ref=${ref}${plan ? `&${plan}` : ""}` : wantsArtist ? `/vin-atis${plan ? `?${plan}` : ""}` : "/");
  }

  const quotes = await loadQuotes(supabase);
  const initialPlan = chosenPlan ?? (wantsArtist || searchParams.ref ? "artist_starter" : "listener");

  return (
    <AuthCard title={wantsArtist ? t("Kreye kont atis ou") : t("Kreye kont ou")} subtitle={t("Rantre nan kominote UpMizik la.")} closable>
      <SignupForm quotes={quotes} initialPlan={initialPlan} referral={searchParams.ref ?? ""} />
    </AuthCard>
  );
}
