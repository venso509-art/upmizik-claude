import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthCard } from "@/components/auth/ui";
import { LoginForm } from "@/components/auth/LoginForm";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `${(await getT())("Konekte")} | UpMizik` };
}

export default async function LoginPage(
  props: { searchParams: Promise<{ konfime?: string; bloke?: string; modpas?: string }> }
) {
  const searchParams = await props.searchParams;
  const t = await getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/");

  const notice = searchParams.bloke
    ? t("Kont ou bloke pa ekip UpMizik la, e nou dekonekte w. Kontakte nou: upmizikcontact@gmail.com.")
    : searchParams.konfime
      ? t("Imèl ou konfime! Konekte kounye a.")
      : undefined;

  return (
    <AuthCard title={t("Byenvini ankò")} subtitle={t("Konekte pou w kontinye koute.")} closable>
      <LoginForm notice={notice} startReset={!!searchParams.modpas} />
    </AuthCard>
  );
}
