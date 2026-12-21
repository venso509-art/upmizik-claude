"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";

// Fòse fèmen mwa ki fini yo kounye a (menm travay ak sa ki kouri poukont li chak èdtan)
export async function finalizeContestNow(): Promise<{ error?: string; closed?: number }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!(await isAdmin(supabase, user?.id))) return { error: "Admin sèlman." };
  const { data, error } = await supabase.rpc("admin_contest_finalize_due");
  if (error) return { error: error.message };
  revalidatePath("/admin/artist-contest");
  return { closed: Number(data ?? 0) };
}
