"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";

export type AccountStatus = "pending" | "approved" | "blocked";

export async function setUserStatus(userId: string, status: AccountStatus): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(supabase, user.id))) return { error: "Se sèlman admin ki ka fè sa." };
  if (userId === user.id && status !== "approved") return { error: "Ou pa ka bloke pwòp kont ou." };

  const { data, error } = await supabase.from("profiles").update({ status }).eq("id", userId).select("id");
  if (error) return { error: `Aksyon an echwe: ${error.message}` };
  if (!data?.length) return { error: "Itilizatè sa a pa jwenn." };

  revalidatePath("/admin");
  revalidatePath("/", "layout");
  return {};
}

// Demann "Mwen bliye modpas mwen": admin nan make kòd la "voye" oswa li anile demann lan
export async function setPasswordResetStatus(id: string, status: "sent" | "cancelled"): Promise<{ error?: string }> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_password_reset", { p_id: id, p_status: status });
  if (error) return { error: `Aksyon an echwe: ${error.message}` };
  revalidatePath("/admin/modpas");
  return {};
}

// Siprime yon kont nèt: baz done a verifye SIPRIME + mo sekrè a, epi l refize si kont lan gen lajan anrejistre
export async function deleteAccount(
  userId: string,
  confirm: string,
  word: string,
  fakeProofs = false,
): Promise<{ error?: string; name?: string; filesRemoved?: number; filesFailed?: number }> {
  if (confirm.trim().toUpperCase() !== "SIPRIME") return { error: "Ekri SIPRIME pou konfime." };
  if (!word.trim()) return { error: "Ekri mo sekrè a." };
  const supabase = await createClient();

  // Lis fichye kont lan AVAN nou siprime l (apre sa, nou pa ka konnen kiyès ki pou li ankò)
  const { data: files } = await supabase.rpc("admin_account_files", { p_user: userId });

  const { data, error } = await supabase.rpc("admin_delete_account", { p_user: userId, p_confirm: confirm, p_word: word, p_fake_proofs: fakeProofs });
  if (error) return { error: error.message.includes("admin_delete_account") ? "Fonksyon an poko pare (migration)." : error.message };

  // Kont lan efase: kounye a efase fichye li yo nan stockage la
  const { removed, failed } = await removeStorageFiles(supabase, (files ?? []) as StorageFile[]);

  revalidatePath("/admin");
  revalidatePath("/admin/sekirite");
  revalidatePath("/", "layout");
  return { name: (data as string | null) ?? undefined, filesRemoved: removed, filesFailed: failed };
}

type StorageFile = { bucket: string; path: string };

// Efase fichye pa bucket, 100 pa 100
async function removeStorageFiles(supabase: Awaited<ReturnType<typeof createClient>>, files: StorageFile[]) {
  const byBucket = new Map<string, string[]>();
  for (const f of files) byBucket.set(f.bucket, [...(byBucket.get(f.bucket) ?? []), f.path]);
  let removed = 0;
  let failed = 0;
  for (const [bucket, paths] of Array.from(byBucket)) {
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const { data, error } = await supabase.storage.from(bucket).remove(chunk);
      if (error) failed += chunk.length;
      else {
        removed += data?.length ?? 0;
        failed += chunk.length - (data?.length ?? 0);
      }
    }
  }
  return { removed, failed };
}

// Netwaye fichye kont ki te deja efase yo (fichye òfelen)
export async function cleanOrphanFiles(): Promise<{ error?: string; removed?: number; failed?: number }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(supabase, user.id))) return { error: "Se sèlman admin ki ka fè sa." };
  const { data, error } = await supabase.rpc("admin_orphan_files", { p_limit: 1000 });
  if (error) return { error: error.message.includes("admin_orphan_files") ? "Fonksyon an poko pare (migration)." : error.message };
  const { removed, failed } = await removeStorageFiles(supabase, (data ?? []) as StorageFile[]);
  revalidatePath("/admin/sekirite");
  return { removed, failed };
}

// Monthly close of stream earnings (payouts phase 4). The database checks the
// finance_admin role and the 2FA session; this only forwards the call.
export async function confirmStreamClose(month: string): Promise<{ error?: string; ok?: boolean }> {
  if (!/^\d{4}-\d{2}-01$/.test(month)) return { error: "Mwa a pa bon." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(supabase, user.id))) return { error: "Se sèlman admin ki ka fè sa." };
  const { error } = await supabase.rpc("confirm_stream_close", { p_month: month });
  if (error) {
    if (error.code === "42501") return { error: "Se sèlman finance admin (ak 2FA) ki ka konfime yon mwa." };
    if (error.message.includes("earlier months")) return { error: "Konfime mwa ki pi ansyen yo anvan." };
    if (error.message.includes("budget")) return { error: "Mete yon bidjè streams pou mwa a anvan." };
    if (error.message.includes("not over")) return { error: "Mwa a poko fini." };
    return { error: error.message };
  }
  revalidatePath("/admin/streams");
  return { ok: true };
}

// ---------- Payouts phase 5a: settings and stream review (finance admin; the DB checks the role + 2FA) ----------
export type PayoutSettingsInput = {
  ratePer1000Micro: number; // USD per 1000 streams, in micro-dollars
  minSeconds: number;
  perDay: number;
  minWithdrawalMicro: number;
  budgetMicro: number;
  paused: boolean;
};

function financeError(error: { code?: string; message: string }): string {
  if (error.code === "42501") return "Se sèlman finance admin (ak 2FA) ki ka fè sa.";
  if (error.code === "23514") return "Youn nan valè yo pa nan limit yo aksepte.";
  return error.message;
}

export async function updatePayoutSettings(input: PayoutSettingsInput): Promise<{ error?: string; ok?: boolean }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(supabase, user.id))) return { error: "Se sèlman admin ki ka fè sa." };
  const ints = [input.ratePer1000Micro, input.minSeconds, input.perDay, input.minWithdrawalMicro, input.budgetMicro];
  if (ints.some((n) => !Number.isSafeInteger(n) || n < 0)) return { error: "Youn nan valè yo pa bon." };
  if (input.ratePer1000Micro % 1000 !== 0) return { error: "Tarif la ka gen 3 chif apre vigil pi plis." };
  const { error } = await supabase.rpc("admin_update_payout_settings", {
    p_changes: {
      rate_micro: input.ratePer1000Micro / 1000,
      stream_min_seconds: input.minSeconds,
      streams_per_listener_day: input.perDay,
      min_withdrawal_micro: input.minWithdrawalMicro,
      monthly_stream_budget_micro: input.budgetMicro,
      payouts_paused: input.paused,
    },
  });
  if (error) return { error: error.message.includes("Invalid rate") ? "Tarif la pa bon (0 a $100 pou 1000)." : financeError(error) };
  revalidatePath("/admin/finans");
  revalidatePath("/admin/streams");
  return { ok: true };
}

export async function reviewStreams(ids: string[], action: "approve" | "reject", note?: string): Promise<{ error?: string; count?: number }> {
  if (ids.length === 0 || ids.length > 500) return { error: "Chwazi ant 1 ak 500 streams." };
  if (action !== "approve" && action !== "reject") return { error: "Aksyon an pa bon." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(supabase, user.id))) return { error: "Se sèlman admin ki ka fè sa." };
  const { data, error } = await supabase.rpc("admin_review_streams", { p_ids: ids, p_action: action, p_note: note ?? null });
  if (error) return { error: financeError(error) };
  revalidatePath("/admin/streams");
  return { count: Number(data ?? 0) };
}

// ---------- Payouts phase 5b: USD withdrawal queue (finance admin; the DB checks role + 2FA) ----------
export async function withdrawalAction(
  id: string,
  action: "approve" | "reject" | "fail" | "pay",
  opts: { note?: string; htgPerUsd?: number; reference?: string } = {},
): Promise<{ error?: string; ok?: boolean }> {
  if (!["approve", "reject", "fail", "pay"].includes(action)) return { error: "Aksyon an pa bon." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(supabase, user.id))) return { error: "Se sèlman admin ki ka fè sa." };
  const { error } = await supabase.rpc("admin_withdrawal_action", {
    p_id: id,
    p_action: action,
    p_note: opts.note ?? null,
    p_htg_per_usd: opts.htgPerUsd ?? null,
    p_reference: opts.reference ?? null,
  });
  if (error) {
    const m = error.message;
    if (m.includes("paused")) return { error: "Retrè yo sispann (Finans > Paramèt). Relanse yo anvan w peye." };
    if (m.includes("reason")) return { error: "Ekri yon rezon." };
    if (m.includes("HTG rate")) return { error: "To HTG a pa bon (ant 50 ak 500)." };
    if (m.includes("reference")) return { error: "Mete referans tranzaksyon an." };
    if (m.includes("Approve the withdrawal")) return { error: "Apwouve retrè a anvan w peye l." };
    if (m.includes("account was deleted")) return { error: "Kont atis la efase: rejte retrè a pito." };
    return { error: financeError(error) };
  }
  revalidatePath("/admin/finans");
  return { ok: true };
}

// ---------- Payouts phase 5c: pay a collaborator their stream share (finance admin) ----------
export async function payCollaborator(
  key: string,
  htgPerUsd: number,
  reference: string,
  expectedMicro: number,
): Promise<{ error?: string; ok?: boolean }> {
  if (!/^[0-9a-f]{32}$/.test(key)) return { error: "Kolaboratè a pa bon." };
  if (!Number.isSafeInteger(expectedMicro) || expectedMicro <= 0) return { error: "Montan an pa bon." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !(await isAdmin(supabase, user.id))) return { error: "Se sèlman admin ki ka fè sa." };
  const { error } = await supabase.rpc("admin_pay_collaborator", {
    p_key: key,
    p_htg_per_usd: htgPerUsd,
    p_reference: reference,
    p_expected_micro: expectedMicro,
  });
  if (error) {
    const m = error.message;
    if (m.includes("paused")) return { error: "Retrè yo sispann (Paramèt). Relanse yo anvan w peye." };
    if (m.includes("HTG rate")) return { error: "To HTG a pa bon (ant 50 ak 500)." };
    if (m.includes("reference")) return { error: m.includes("Already") ? "Referans sa a deja itilize pou kolaboratè sa a." : "Mete referans tranzaksyon an." };
    if (m.includes("minimum")) return { error: "Montan an poko rive minimòm lan." };
    if (m.includes("amount due changed")) return { error: "Montan an chanje depi w louvri paj la. Rechaje paj la epi verifye anvan w peye." };
    if (m.includes("Nothing is due")) return { error: "Pa gen anyen pou peye kolaboratè sa a ankò." };
    if (m.includes("no phone")) return { error: "Kolaboratè sa a pa gen telefòn oswa metòd. Mande atis la ajoute yo nan pataj chante a." };
    return { error: financeError(error) };
  }
  revalidatePath("/admin/finans");
  return { ok: true };
}
