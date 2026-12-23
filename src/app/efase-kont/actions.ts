"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type DeleteState = { error?: string } | undefined;

export async function deleteAccount(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Ou dwe konekte." };

  const confirm = String(formData.get("confirm") ?? "").trim().toUpperCase();
  if (confirm !== "EFASE") return { error: "Ekri EFASE pou konfime." };

  const { data, error } = await supabase.rpc("delete_my_account", { p_confirm: confirm });
  if (error) {
    console.error("delete_my_account", error);
    return { error: "Nou pa t ka efase kont lan. Eseye ankò pita." };
  }
  const res = data as { ok: boolean; error?: string } | null;
  if (!res?.ok) return { error: res?.error ?? "Nou pa t ka efase kont lan." };

  // Sesyon yo deja efase nan baz done a; nou retire bonbon yo sou aparèy sa a tou
  await supabase.auth.signOut({ scope: "local" }).catch(() => {});
  redirect("/efase-kont?fini=1");
}
