import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthCard } from "@/components/auth/ui";
import { NewReelForm } from "@/components/reels/NewReelForm";
import { isPro } from "@/lib/pro";
import { getT } from "@/lib/i18n/server";
import { displayTitle } from "@/lib/displayTitle";

export const metadata: Metadata = { title: "Mete yon reel | UpMizik" };

// Pro artists upload a short video here
export default async function NewReelPage() {
  const t = await getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");

  const { data: me } = await supabase.from("profiles").select("role, status, pro_until").eq("id", user.id).maybeSingle();
  if (me?.role !== "artist" || me.status !== "approved") redirect("/vin-atis");

  if (!isPro(me.pro_until)) {
    return (
      <AuthCard title={t("Reels yo se pou atis Pro")} subtitle={t("Vin Pro pou w ka mete videyo kout sou UpMizik.")}>
        <Link href="/pwofil" className="btn-primary block rounded-xl px-4 py-3 text-center">
          {t("Vin atis Pro")}
        </Link>
      </AuthCard>
    );
  }

  const { data: songs } = await supabase
    .from("songs")
    .select("id, title")
    .eq("artist_id", user.id)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <AuthCard title={t("Mete yon reel")} subtitle={t("Yon videyo vètikal jiska 60 segonn, Full HD oswa 4K.")}>
      <NewReelForm songs={(songs ?? []).map((s) => ({ id: s.id, title: displayTitle(s.title) }))} />
    </AuthCard>
  );
}
