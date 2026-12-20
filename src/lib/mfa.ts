import type { SupabaseClient } from "@supabase/supabase-js";

// 2FA: èske moun ki konekte a aktive 2FA men poko tape kòd la nan sesyon sa a?
// (Li li tikè sesyon an sèlman, li pa rele sèvè a.)
export async function needsMfaCode(supabase: SupabaseClient) {
  const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  return !!data && data.nextLevel === "aal2" && data.currentLevel !== "aal2";
}

// Adrès retou apre kòd la: sèlman yon chemen sou sit la (pa janm yon lòt sit)
export function safeNext(next: string | null | undefined, fallback = "/admin") {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}
