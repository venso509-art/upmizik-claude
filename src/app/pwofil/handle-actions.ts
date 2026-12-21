"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { tk } from "@/lib/i18n/core";

// Atis Pro a chwazi oswa chanje lyen pwofil li (baz done a verifye Pro, fòma ak non ki deja pran yo)
export async function setMyHandle(handle: string | null): Promise<{ error?: string; handle?: string | null }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: tk("Ou dwe konekte.") };
  const { data, error } = await supabase.rpc("set_my_handle", { p_handle: handle });
  if (error) return { error: error.message };
  revalidatePath("/pwofil");
  revalidatePath(`/atis/${user.id}`);
  return { handle: (data as string | null) ?? null };
}
