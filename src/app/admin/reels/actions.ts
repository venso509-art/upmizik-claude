"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

// Hide or show a reported reel (the DB checks that the caller is an admin)
export async function setReelHidden(formData: FormData) {
  const reelId = String(formData.get("reel") ?? "");
  const hidden = formData.get("hidden") === "1";
  if (!reelId) return;
  const supabase = await createClient();
  await supabase.rpc("admin_set_reel_hidden", { p_reel: reelId, p_hidden: hidden });
  revalidatePath("/admin/reels");
}
