import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { siteOrigin } from "@/lib/siteOrigin";
import { needsMfaCode } from "@/lib/mfa";

// Lyen imèl yo (konfimasyon, "magic link") ak koneksyon Google mennen isit la ak yon "code".
// Nou echanje code sa a kont yon sesyon, epi itilizatè a konekte.
// "next" = paj moun nan te ye a (egz: chante l t ap koute a), pou n mennen l tounen la.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const next = request.nextUrl.searchParams.get("next");
  // Vrè adrès sit la (pa "localhost:3000" Coolify a)
  const origin = siteOrigin(request);
  // Sèlman yon chemen sou sit la (pa yon lòt sit). Navigatè yo li "/\sit.com" tankou "//sit.com",
  // kidonk nou refize tou "\" ak karaktè kontwòl yo, epi nou verifye adrès final la rete sou UpMizik.
  let safeNext = "/";
  if (next && next.startsWith("/") && !next.startsWith("//") && !/[\\\u0000-\u001f]/.test(next)) {
    const target = new URL(next, origin);
    if (target.origin === origin) safeNext = target.pathname + target.search + target.hash;
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // 2FA aktive (admin): kòd 6 chif la anvan, menm jan ak koneksyon modpas la
      if (await needsMfaCode(supabase)) return NextResponse.redirect(new URL(`/konekte/2fa?next=${encodeURIComponent(safeNext)}`, origin));
      return NextResponse.redirect(new URL(safeNext, origin));
    }
  }

  // Sa rive sitou si moun nan louvri lyen an nan yon lòt navigatè.
  // Imèl la konfime kanmenm: li jis bezwen konekte.
  return NextResponse.redirect(new URL("/konekte?konfime=1", origin));
}
