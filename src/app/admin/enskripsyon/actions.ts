"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { sendEmail } from "@/lib/email";
import { registrationApprovedTemplates, registrationRejectedTemplates } from "@/lib/adminTemplates";

export type NotifyChannel = "email" | "whatsapp";

type ReviewResult = { error?: string; emailedTo?: string; emailError?: string };

// Fonksyon SQL la verifye dwa admin nan, epi li aktive kont atis la si l apwouve.
// Si admin nan chwazi "imèl", avi a pati otomatikman bay atis la (Resend, noreply@upmizik.com).
// Si l chwazi "WhatsApp", paj la louvri WhatsApp ak mesaj la deja ekri.
export async function reviewRegistration(id: string, approve: boolean, note = "", channel: NotifyChannel = "email"): Promise<ReviewResult> {
  if (!approve && !note.trim()) return { error: "Eksplike poukisa w rejte l (atis la ap wè rezon sa a)." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("review_artist_registration", {
    p_id: id,
    p_approve: approve,
    p_note: approve ? null : note.trim(),
  });
  if (error) return { error: error.message };

  revalidatePath("/admin", "layout");
  revalidatePath("/dashboard");

  if (channel !== "email") return {};

  // Imèl otomatik la. Desizyon an deja anrejistre: yon erè isit la pa anile l.
  const { data: reg } = await supabase
    .from("artist_registrations")
    .select("artist_id, artist:profiles!artist_registrations_artist_id_fkey(display_name)")
    .eq("id", id)
    .maybeSingle<{ artist_id: string; artist: { display_name: string } | { display_name: string }[] | null }>();
  if (!reg) return { emailError: "Nou pa jwenn enskripsyon an pou n voye imèl la." };

  const { data: users } = await supabase.rpc("admin_list_users");
  const email = ((users ?? []) as { id: string; email: string | null }[]).find((u) => u.id === reg.artist_id)?.email;
  if (!email) return { emailError: "Atis sa a pa gen imèl sou kont li." };

  const artist = Array.isArray(reg.artist) ? reg.artist[0] : reg.artist;
  const name = artist?.display_name?.replace(/_/g, " ").trim() || "Atis";
  const text = approve ? registrationApprovedTemplates(name)[0].text : registrationRejectedTemplates(name, note.trim())[0].text;
  const subject = approve ? "Kont atis UpMizik ou apwouve 🎉" : "Enskripsyon UpMizik ou: nou bezwen yon nouvo prèv";

  const sent = await sendEmail(email, subject, text);
  if (sent.error) return { emailError: sent.error };
  return { emailedTo: email };
}
