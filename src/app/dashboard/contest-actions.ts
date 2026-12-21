"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Atis la antre nan Artist Contest mwa a ak yon chante (tout règ yo nan fonksyon baz done a: contest_join)
export async function joinContest(songId: string): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Ou dwe konekte." };
  if (!/^[0-9a-f-]{36}$/i.test(songId)) return { error: "Chwazi yon chante." };

  const { error } = await supabase.rpc("contest_join", { p_song: songId });
  if (error) return { error: error.message };
  revalidatePath("/dashboard");
  return {};
}
