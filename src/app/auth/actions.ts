"use server";

import { artistPlanFrom } from "@/lib/plans";
import { passwordProblem } from "@/lib/password";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { AuthError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { needsMfaCode } from "@/lib/mfa";
import { tk } from "@/lib/i18n/core";

// badPassword: imèl/modpas pa bon (pou paj la konte echèk yo); resetPending: imèl la gen yon demann kòd aktif
export type AuthState = { error?: string; message?: string; badPassword?: boolean; resetPending?: boolean } | undefined;

// Tradui erè Supabase yo an Kreyòl
function translateError(error: AuthError): string {
  switch (error.code) {
    case "invalid_credentials":
      return tk("Imèl oswa modpas la pa kòrèk.");
    case "email_not_confirmed":
      return tk("Ou poko konfime imèl ou. Tcheke bwat imèl ou (ak dosye spam lan).");
    case "user_already_exists":
      return tk("Gen yon kont ki deja egziste ak imèl sa a.");
    case "weak_password":
      return tk("Modpas la dwe gen yon lèt miniskil, yon lèt majiskil, yon chif AK yon senbòl (egz: Konpa2026!).");
    case "over_email_send_rate_limit":
      return tk("Nou voye twòp imèl konfimasyon nan dènye èdtan an. Eseye ankò pita.");
    case "same_password":
      return tk("Chwazi yon modpas ki diferan de ansyen an.");
    case "over_request_rate_limit":
      return tk("Twòp tantativ soti nan koneksyon ou. Tann kèk minit epi eseye ankò.");
    default:
      return `Gen yon erè ki rive: ${error.message}`;
  }
}

// Koutè yo kreye kont ak Google sèlman (GoogleButton). Baz done a refize
// nouvo kont imèl ki pa atis (migration 20270101000045).
export type ArtistSignupResult = { error?: string; ok?: boolean; email?: string; needsEmailConfirmation?: boolean };

const PROOF_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

// Enskripsyon ATIS an yon sèl etap: kont + PIN + prèv peman frè enskripsyon an.
// Mache menm si "Confirm email" aktive (moun nan poko konekte): fonksyon SQL
// complete_artist_signup aksepte sèlman yon kont atis ki fèk kreye.
export async function signupArtist(formData: FormData): Promise<ArtistSignupResult> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const location = String(formData.get("location") ?? "").trim().slice(0, 100);
  // Pseudo manm afilye ki envite atis la (opsyonèl)
  const referral = String(formData.get("referral") ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
  const pin = String(formData.get("pin") ?? "").trim();
  const pinConfirm = String(formData.get("pin_confirm") ?? "").trim();
  const method = formData.get("method") === "natcash" ? "natcash" : "moncash";
  const transactionRef = String(formData.get("transaction_ref") ?? "").trim();
  const proof = formData.get("proof");
  const planCode = artistPlanFrom(formData.get("plan_code"));

  if (!email || !displayName) return { error: tk("Ranpli tout chan yo.") };
  const pwProblem = passwordProblem(password);
  if (pwProblem) return { error: pwProblem };
  if (phone.replace(/\D/g, "").length < 8) return { error: tk("Mete yon nimewo telefòn/WhatsApp valid.") };
  if (!/^\d{4,6}$/.test(pin)) return { error: tk("PIN nan dwe gen 4 a 6 chif.") };
  if (pin !== pinConfirm) return { error: tk("2 PIN yo pa menm.") };
  if (!(proof instanceof File) || proof.size === 0) return { error: tk("Ajoute foto prèv peman an.") };
  const ext = proof.name.split(".").pop()?.toLowerCase() ?? "";
  if (!PROOF_TYPES[ext]) return { error: tk("Prèv la dwe yon foto JPG, PNG oswa WebP.") };
  if (proof.size > 5 * 1024 * 1024) return { error: tk("Foto a twò gwo. Maksimòm: 5 MB.") };

  // 1. Kreye kont lan
  const origin = (await headers()).get("origin") ?? "";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      // Telefòn nan ale nan tablo prive artist_private (pa nan profile piblik la)
      // Zòn nan (vil/depatman/peyi) ale sou pwofil piblik la pou CV atis la
      data: { display_name: displayName, role: "artist", phone, location: location || null, referral: referral || null },
      emailRedirectTo: `${origin}/auth/callback`,
    },
  });
  if (error) return { error: translateError(error) };
  // Lè "Confirm email" aktive, Supabase pa di si imèl la deja itilize: li retounen yon kont san "identities"
  if (!data.user || data.user.identities?.length === 0) return { error: tk("Gen yon kont ki deja egziste ak imèl sa a.") };

  // 2. Voye foto prèv la nan folder kont lan
  const proofPath = `registration/${data.user.id}/${crypto.randomUUID()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from("donation-proofs")
    .upload(proofPath, proof, { contentType: PROOF_TYPES[ext], upsert: false });
  if (uploadError) {
    return { error: `Kont ou kreye, men foto prèv la pa monte (${uploadError.message}). Konekte epi voye l ankò sou dashboard ou.` };
  }

  // 3. PIN chifre + demann peman an
  const { error: rpcError } = await supabase.rpc("complete_artist_signup", {
    p_user_id: data.user.id,
    p_pin: pin,
    p_method: method,
    p_transaction_ref: transactionRef || null,
    p_proof_path: proofPath,
    p_plan_code: planCode,
  });
  if (rpcError) {
    return { error: `Kont ou kreye, men demann lan pa anrejistre (${rpcError.message}). Konekte epi voye prèv la ankò sou dashboard ou.` };
  }

  // Modération manyèl: kont lan rete an "standby" jiskaske admin nan apwouve l,
  // kidonk nou dekonekte atis la touswit (lè "Confirm email" dezaktive, Supabase te konekte l).
  if (data.session) {
    await supabase.auth.signOut();
    revalidatePath("/", "layout");
  }
  return { ok: true, email, needsEmailConfirmation: !data.session };
}

// Retounen yon mesaj si atis la pa gen dwa konekte kounye a, oswa null si l ka konekte
async function artistLoginBlock(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  profile: { role: string; status: string } | null,
): Promise<string | null> {
  if (profile?.role !== "artist" || profile.status === "approved") return null;
  if (profile.status === "blocked") return tk("Kont atis ou bloke. Kontakte ekip UpMizik la: upmizikcontact@gmail.com.");

  const { data: last } = await supabase
    .from("artist_registrations")
    .select("status")
    .eq("artist_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (last?.status === "pending") {
    return tk("Kont atis ou ap tann validasyon admin. W ap ka konekte depi ekip UpMizik la apwouve l.");
  }
  return null; // prèv rejte oswa pa janm voye: li ka konekte pou l voye yon nouvo prèv
}

// Koneksyon ak imèl + modpas, san redireksyon (paj login nan ak pop-up koutè a itilize l)
async function passwordLogin(email: string, password: string): Promise<{ error?: string; role?: string; badPassword?: boolean }> {
  if (!email || !password) return { error: tk("Ranpli imèl ak modpas ou.") };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  // Jounal sekirite: anrejistre chak tantativ (reyisi oswa echwe), ak IP ak navigatè a
  const h = await headers();
  await supabase.rpc("log_login", {
    p_email: email,
    p_success: !error,
    p_ip: h.get("x-forwarded-for")?.split(",")[0].trim() ?? h.get("x-real-ip") ?? null,
    p_user_agent: h.get("user-agent"),
  });

  if (error) return { error: translateError(error), badPassword: error.code === "invalid_credentials" };

  // Atis yo ateri sou dashboard yo; koutè yo sou paj akèy la
  const { data: profile } = await supabase.from("profiles").select("role, status").eq("id", data.user.id).single();

  // Modération manyèl: yon atis pa ka konekte toutotan admin nan pa apwouve kont li.
  // Eksepsyon: si prèv peman li te rejte (oswa li pa t janm rive), li ka konekte pou l voye yon lòt.
  // Nenpòt kont bloke (atis OSWA koutè) pa ka konekte ditou
  if (profile?.status === "blocked") {
    await supabase.auth.signOut();
    return { error: tk("Kont ou bloke. Kontakte ekip UpMizik la: upmizikcontact@gmail.com.") };
  }
  const blocked = await artistLoginBlock(supabase, data.user.id, profile);
  if (blocked) {
    await supabase.auth.signOut();
    return { error: blocked };
  }

  return { role: profile?.role };
}

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const email = String(formData.get("email") ?? "").trim();
  const res = await passwordLogin(email, String(formData.get("password") ?? ""));
  if (res.error) {
    // Si moun nan te deja mande yon kòd pou imèl sa a, paj la montre espas kòd la touswit
    return { error: res.error, badPassword: res.badPassword, resetPending: res.badPassword ? await checkPasswordReset(email) : false };
  }
  revalidatePath("/", "layout");
  // 2FA aktive: mande kòd 6 chif la touswit apre modpas la
  if (await needsMfaCode(await createClient())) redirect("/konekte/2fa");
  redirect(res.role === "artist" ? "/dashboard" : "/");
}

// ===== Pop-up koutè a (ListenerAuthPrompt): moun nan rete sou paj la, mizik la kontinye =====
export type QuickAuthResult = { error?: string; ok?: boolean; message?: string };

export async function quickLogin(formData: FormData): Promise<QuickAuthResult> {
  const res = await passwordLogin(String(formData.get("email") ?? "").trim(), String(formData.get("password") ?? ""));
  if (res.error) return { error: res.error };
  revalidatePath("/", "layout");
  return { ok: true };
}


// ===== Mwen bliye modpas mwen: kòd 6 chif ekip UpMizik la voye sou WhatsApp oswa pa imèl =====
// (fonksyon SQL yo nan migration 20261205000000_password_reset_codes.sql)

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function checkPasswordReset(email: string): Promise<boolean> {
  if (!EMAIL_RE.test(email.trim())) return false;
  const { data } = await (await createClient()).rpc("has_password_reset", { p_email: email.trim() });
  return data === true;
}

// "Mwen bliye modpas mwen":
// - IMÈL (otomatik): Supabase voye yon kòd 6 chif pa Resend (noreply@upmizik.com), SÈLMAN
//   bay imèl kont lan. Pa janm bay yon lòt adrès: konsa pèsonn pa ka resevwa kòd yon lòt kont.
// - WHATSAPP (sekou, pou moun ki pa gen aksè ak imèl yo ankò): sit la kreye yon kòd epi
//   admin nan voye l alamen (/admin/modpas), tankou anvan.
export async function requestPasswordReset(formData: FormData): Promise<QuickAuthResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const kind = formData.get("contact_kind") === "email" ? "email" : "whatsapp";
  const contact = String(formData.get("contact") ?? "").trim();

  if (!EMAIL_RE.test(email)) return { error: tk("Mete imèl kont ou an.") };
  const supabase = await createClient();

  if (kind === "email") {
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    if (error) return { error: translateError(error) };
    // Pou admin nan wè l nan /admin/modpas (li pa bezwen fè anyen)
    await supabase.rpc("log_password_reset_email", { p_email: email });
    return { ok: true };
  }

  if (contact.replace(/\D/g, "").length < 8) return { error: tk("Mete yon nimewo WhatsApp valid (egz: +509 3412 3456).") };
  const { error } = await supabase.rpc("request_password_reset", { p_email: email, p_contact_kind: kind, p_contact: contact });
  if (error) return { error: error.message };
  return { ok: true };
}

// Verifye kòd la.
// - Kòd WhatsApp (admin nan te voye l): nou verifye l isit la menm.
// - Kòd imèl otomatik la (Supabase): nou tcheke fòma a sèlman. Nou verifye l vrèman nan
//   dènye etap la (resetPasswordWithCode), pou moun nan pa konekte anvan l chwazi nouvo modpas li.
export async function verifyResetCode(email: string, code: string): Promise<QuickAuthResult> {
  if (!/^\d{6}$/.test(code.trim())) return { error: tk("Kòd la gen 6 chif.") };
  const supabase = await createClient();

  const { data: hasWhatsAppCode } = await supabase.rpc("has_password_reset", { p_email: email.trim() });
  if (!hasWhatsAppCode) return { ok: true };

  const { data, error } = await supabase.rpc("verify_reset_code", { p_email: email.trim(), p_code: code.trim() });
  if (error) return { error: `Gen yon erè ki rive: ${error.message}` };
  if (data) return { error: String(data) };
  return { ok: true };
}

// Chanje modpas la ak kòd la, epi konekte moun nan touswit ak nouvo modpas la
export async function resetPasswordWithCode(formData: FormData): Promise<QuickAuthResult & { role?: string }> {
  const email = String(formData.get("email") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("password_confirm") ?? "");

  const pwProblem = passwordProblem(password);
  if (pwProblem) return { error: pwProblem };
  if (password !== confirm) return { error: tk("2 modpas yo pa menm.") };

  const supabase = await createClient();
  const { data: hasWhatsAppCode } = await supabase.rpc("has_password_reset", { p_email: email });

  if (hasWhatsAppCode) {
    const { data, error } = await supabase.rpc("reset_password_with_code", { p_email: email, p_code: code, p_new_password: password });
    if (error) return { error: `Gen yon erè ki rive: ${error.message}` };
    if (data) return { error: String(data) };
  } else {
    // Kòd imèl otomatik la: verifye l kounye a, apre sa chanje modpas la
    const otp = await supabase.auth.verifyOtp({ email: email.toLowerCase(), token: code, type: "recovery" });
    if (otp.error || !otp.data.user) return { error: tk("Kòd la pa bon oswa li ekspire. Mande yon nouvo kòd.") };

    // Yon kont bloke (oswa atis ki poko apwouve) pa ka chanje modpas li pou l konekte
    const { data: profile } = await supabase.from("profiles").select("role, status").eq("id", otp.data.user.id).single();
    const blocked =
      profile?.status === "blocked"
        ? tk("Kont ou bloke. Kontakte ekip UpMizik la: upmizikcontact@gmail.com.")
        : await artistLoginBlock(supabase, otp.data.user.id, profile);
    if (blocked) {
      await supabase.auth.signOut();
      return { error: blocked };
    }

    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      await supabase.auth.signOut();
      return { error: translateError(error) };
    }
    await supabase.rpc("complete_password_reset_email");
  }

  const res = await passwordLogin(email, password);
  if (res.error) return { ok: true, message: `Modpas ou chanje ✅ ${res.error}` };
  revalidatePath("/", "layout");
  return { ok: true, role: res.role };
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/");
}
