"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Reserve a place in the next contest (song = automatic entry; null = reminder only).
// All rules live in the database function contest_reserve.
export async function reserveContest(songId: string | null): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Ou dwe konekte." };
  if (songId !== null && !/^[0-9a-f-]{36}$/i.test(songId)) return { error: "Chwazi yon chante." };

  const { error } = await supabase.rpc("contest_reserve", { p_song: songId });
  if (error) return { error: error.message };
  revalidatePath("/artist-contest");
  return {};
}

export async function cancelContestReservation(): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Ou dwe konekte." };

  const { error } = await supabase.rpc("contest_unreserve");
  if (error) return { error: error.message };
  revalidatePath("/artist-contest");
  return {};
}
