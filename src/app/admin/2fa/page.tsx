import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { MfaSetup } from "@/components/admin/MfaSetup";

export const metadata: Metadata = { title: "Admin: 2FA | UpMizik" };

export default async function AdminMfaPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");
  if (!(await isAdmin(supabase, user.id))) redirect("/");

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <AdminTabs />
      <h1 className="text-3xl font-extrabold tracking-tight text-white">🔐 2FA (kòd sekirite)</h1>
      <p className="mt-1 text-zinc-400">Pwoteje kont admin ou ak yon kòd 6 chif ki chanje chak 30 segonn sou telefòn ou.</p>
      <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
        <MfaSetup />
      </section>
      <p className="mt-6 text-sm text-zinc-500">
        Si w pèdi telefòn ou: ale sou Supabase → Authentication → Users → kont ou → retire faktè MFA a, epi aktive l ankò ak nouvo telefòn nan.
      </p>
    </div>
  );
}
