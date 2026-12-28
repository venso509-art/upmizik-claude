"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { bunnyConfig, deleteBunnyVideo } from "@/lib/bunny";

// Hide or show a reported reel (the DB checks that the caller is an admin)
export async function setReelHidden(formData: FormData) {
  const reelId = String(formData.get("reel") ?? "");
  const hidden = formData.get("hidden") === "1";
  if (!reelId) return;
  const supabase = await createClient();
  await supabase.rpc("admin_set_reel_hidden", { p_reel: reelId, p_hidden: hidden });
  revalidatePath("/admin/reels");
}

// Delete a reported reel for good (admin): the row, then the video on Bunny
export async function deleteReel(formData: FormData) {
  const reelId = String(formData.get("reel") ?? "");
  const cfg = bunnyConfig();
  if (!reelId || !cfg) return;
  const supabase = await createClient();
  const { data: row } = await supabase.from("reels").select("cover_path").eq("id", reelId).maybeSingle<{ cover_path: string | null }>();
  const { data: videoId, error } = await supabase.rpc("reel_delete", { p_secret: cfg.secret, p_reel: reelId });
  if (!error && row?.cover_path) await supabase.storage.from("covers").remove([row.cover_path]);
  if (!error && typeof videoId === "string" && (await deleteBunnyVideo(cfg, videoId))) {
    await supabase.rpc("reel_cleanup_done", { p_secret: cfg.secret, p_ids: [videoId] });
  }
  revalidatePath("/admin/reels");
}
