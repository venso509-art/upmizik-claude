import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthCard } from "@/components/auth/ui";
import { UploadTabs } from "@/components/upload/UploadTabs";
import { AccountStatusNotice } from "@/components/AccountStatusNotice";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t("Upload")} | UpMizik` };
}

export default async function UploadPage(props: { searchParams: Promise<{ mode?: string }> }) {
  const searchParams = await props.searchParams;
  const t = await getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");

  const { data: profile } = await supabase.from("profiles").select("role, status").eq("id", user.id).single();

  if (profile?.role !== "artist") {
    return (
      <AuthCard title={t("Sèlman pou atis")} subtitle={t("Kont ou se yon kont koutè.")}>
        <p className="text-zinc-300">
          {t("Se sèlman atis ki ka upload mizik sou UpMizik. Ou ka kontinye koute tout chante yo sou")}{" "}
          <Link href="/" className="text-fuchsia-400 hover:text-fuchsia-300">
            {t("paj akèy la")}
          </Link>
          .
        </p>
      </AuthCard>
    );
  }

  if (profile.status !== "approved") {
    return (
      <AuthCard
        title={profile.status === "blocked" ? t("Kont ou bloke") : t("Kont ou ap tann validasyon admin")}
        subtitle={t("Ou poko ka pibliye mizik.")}
      >
        <AccountStatusNotice status={profile.status} />
      </AuthCard>
    );
  }

  // Plan atis la (Starter oswa Pro) dwe aktif pou pibliye
  const { data: canUpload } = await supabase.rpc("can_upload_tracks", { p_user: user.id });
  if (canUpload === false) {
    return (
      <AuthCard title={t("Plan atis ou fini")} subtitle={t("Renouvle plan ou pou w ka pibliye nouvo mizik.")}>
        <p className="text-zinc-300">{t("Mizik ou deja pibliye yo rete sou UpMizik. Pou w mete nouvo chante, chwazi Atis Starter oswa Atis Pro.")}</p>
        <Link href="/plan" className="btn-primary mt-6 inline-block rounded-full px-6 py-3">
          {t("Wè plan yo")}
        </Link>
      </AuthCard>
    );
  }

  // Atis Pro: fichye pi gwo ak plis kolaboratè (false si migration Pro a poko kouri)
  const { data: pro } = await supabase.rpc("is_pro", { p_user: user.id });

  return (
    <AuthCard title={t("Pibliye mizik")} subtitle={t("Yon chante, oswa tout yon pwojè (Album, EP, Mixtape, Demo) yon sèl kou.")}>
      <UploadTabs userId={user.id} pro={pro === true} initial={searchParams.mode === "pwoje" ? "project" : "single"} />
    </AuthCard>
  );
}
