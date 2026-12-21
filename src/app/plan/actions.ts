"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { tk } from "@/lib/i18n/core";
import { PAID_CODES, type PlanCode } from "@/lib/plans";

const PROOF_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

export type PlanResult = { error?: string; ok?: boolean };

// Atis la chwazi yon plan epi l voye prèv peman an. Pri a kalkile nan baz done a (request_subscription),
// se sèlman kòd plan an ki soti nan fòm nan. Plan an aktive lè yon admin valide peman an.
export async function requestPlan(formData: FormData): Promise<PlanResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: tk("Ou dwe konekte.") };

  const code = String(formData.get("plan") ?? "") as PlanCode;
  if (!PAID_CODES.includes(code)) return { error: tk("Plan sa a pa egziste.") };
  const method = formData.get("method") === "natcash" ? "natcash" : "moncash";
  const transactionRef = String(formData.get("transaction_ref") ?? "").trim().slice(0, 60);
  const proof = formData.get("proof");
  if (!(proof instanceof File) || proof.size === 0) return { error: tk("Ajoute foto prèv peman an.") };
  const ext = proof.name.split(".").pop()?.toLowerCase() ?? "";
  if (!PROOF_TYPES[ext]) return { error: tk("Prèv la dwe yon foto JPG, PNG oswa WebP.") };
  if (proof.size > 5 * 1024 * 1024) return { error: tk("Foto a twò gwo. Maksimòm: 5 MB.") };

  const proofPath = `plan/${user.id}/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from("donation-proofs")
    .upload(proofPath, proof, { contentType: PROOF_TYPES[ext], upsert: false });
  if (uploadError) return { error: tk("Foto prèv la pa monte. Eseye ankò.") };

  const { error } = await supabase.rpc("request_subscription", {
    p_plan_code: code,
    p_method: method,
    p_transaction_ref: transactionRef,
    p_proof_path: proofPath,
  });
  if (error) {
    await supabase.storage.from("donation-proofs").remove([proofPath]);
    return { error: error.message };
  }

  revalidatePath("/plan");
  revalidatePath("/dashboard/plan");
  return { ok: true };
}

// Admin: apwouve oswa rejte yon peman plan (baz done a verifye se admin)
export async function decideSubscription(id: string, action: "approve" | "reject", note: string): Promise<PlanResult> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_subscription", { p_id: id, p_action: action, p_note: note || null });
  if (error) return { error: error.message };
  revalidatePath("/admin/abonman");
  revalidatePath("/plan");
  return { ok: true };
}
