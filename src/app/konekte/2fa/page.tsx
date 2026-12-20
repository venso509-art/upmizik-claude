import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AuthCard } from "@/components/auth/ui";
import { MfaCodeForm } from "@/components/auth/MfaCodeForm";
import { needsMfaCode, safeNext } from "@/lib/mfa";
import { getT } from "@/lib/i18n/server";

export function generateMetadata(): Metadata {
  return { title: `${getT()("Kòd 2FA")} | UpMizik` };
}

export default async function MfaPage({ searchParams }: { searchParams: { next?: string } }) {
  const t = getT();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");

  const next = safeNext(searchParams.next);
  if (!(await needsMfaCode(supabase))) redirect(next);

  return (
    <AuthCard title={t("Kòd sekirite")} subtitle={t("Kont ou pwoteje ak 2FA. Yon dènye etap.")}>
      <MfaCodeForm next={next} />
    </AuthCard>
  );
}
