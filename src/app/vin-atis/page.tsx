import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthCard } from "@/components/auth/ui";
import { BecomeArtistForm } from "@/components/registration/BecomeArtistForm";
import { getT } from "@/lib/i18n/server";
import { tk } from "@/lib/i18n/core";
import { Rich } from "@/components/Rich";
import { isArtistPlan, loadQuotes } from "@/lib/plans";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t("Vin atis")} | UpMizik` };
}

const PERKS = [
  tk("Pibliye chante w, EP, Mixtape ak Album"),
  tk("Resevwa don fanatik yo sou MonCash/NatCash"),
  tk("Wè estatistik ekout ou ak revni w"),
  tk("Trofe, disk sètifye ak plak fizik"),
];

// Yon koutè ki konekte vin atis (san li pa kreye yon nouvo kont)
export default async function BecomeArtistPage(props: { searchParams: Promise<{ ref?: string; plan?: string }> }) {
  const searchParams = await props.searchParams;
  const t = await getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const q = new URLSearchParams({ wol: "atis" });
    if (searchParams.ref) q.set("ref", searchParams.ref);
    if (isArtistPlan(searchParams.plan)) q.set("plan", searchParams.plan);
    redirect(`/enskri?${q}`);
  }

  const { data: profile } = await supabase.from("profiles").select("display_name, role, location").eq("id", user.id).single();
  if (profile?.role === "artist") redirect("/dashboard");

  const { data: last } = await supabase
    .from("artist_registrations")
    .select("status, admin_note, created_at")
    .eq("artist_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (last?.status === "pending") {
    return (
      <AuthCard title={t("Demann ou an ap tann")} subtitle={t("Ekip UpMizik la ap verifye prèv peman an.")}>
        <div className="space-y-4 text-sm text-zinc-300">
          <p>
            <Rich boldClass="text-white" text={t("Depi admin nan valide l, kont ou ap vin yon <b>kont atis</b> e w ap resevwa yon notifikasyon. Pandan tan sa a, ou ka kontinye koute mizik nòmalman.")} />
          </p>
          <Link href="/" className="btn-primary block rounded-xl px-4 py-3 text-center font-semibold">
            {t("Kontinye koute mizik")}
          </Link>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard title={t("Vin atis sou UpMizik")} subtitle={t("Ranpli rès enfòmasyon yo. Kont ou a rete menm jan an: menm imèl, menm modpas.")}>
      <ul className="mb-6 grid gap-2 text-sm text-zinc-300 sm:grid-cols-2">
        {PERKS.map((p) => (
          <li key={p} className="rounded-lg bg-zinc-900 px-3 py-2">
            {t(p)}
          </li>
        ))}
      </ul>
      {last?.status === "rejected" && (
        <p className="mb-5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
          {t("Dènye prèv ou a te rejte")}
          {last.admin_note ? `: ${last.admin_note}` : "."} {t("Ou ka voye yon nouvo demann.")}
        </p>
      )}
      <BecomeArtistForm quotes={await loadQuotes(supabase)} initialPlan={isArtistPlan(searchParams.plan) ? searchParams.plan : "artist_starter"} name={profile?.display_name ?? ""} location={profile?.location ?? null} referral={searchParams.ref ?? ""} />
    </AuthCard>
  );
}
