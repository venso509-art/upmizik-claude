import { NextResponse, type NextRequest } from "next/server";
import { isShareSlug, normalizeSource, SOURCE_COOKIE } from "@/lib/shareCard/text";
import { siteOrigin } from "@/lib/siteOrigin";
import { publicClient } from "@/lib/shareCard/server";

export const dynamic = "force-dynamic";

// Link previews (Facebook, WhatsApp, X...) and scripts are not people: we don't count them
const BOT_RE = /bot|crawler|spider|crawling|facebookexternalhit|facebot|whatsapp\/|telegram|slack|discord|preview|embedly|curl|wget|python|headless/i;

// upmizik.com/s/<slug>?src=tiktok → counts the visit by source (no personal data),
// remembers the source for 7 days so the plays can be attributed, then opens the song page.
export async function GET(req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const params = await props.params;
  const url = req.nextUrl;
  const origin = siteOrigin(req);
  const home = new URL("/", origin);
  if (!isShareSlug(params.slug)) return NextResponse.redirect(home, 302);

  const source = normalizeSource(url.searchParams.get("src"));
  const ua = req.headers.get("user-agent") ?? "";
  const supabase = publicClient();

  let songId: string | null = null;
  if (BOT_RE.test(ua) || !ua) {
    // Previews still need to land on the song page (its OG card), without being counted
    const { data } = await supabase.from("songs").select("id").eq("share_slug", params.slug).maybeSingle();
    songId = data?.id ?? null;
  } else {
    const { data } = await supabase.rpc("record_share_visit", { p_slug: params.slug, p_source: source });
    songId = (data as string | null) ?? null;
  }
  if (!songId) return NextResponse.redirect(home, 302);

  const res = NextResponse.redirect(new URL(`/chante/${songId}`, origin), 302);
  res.headers.set("Cache-Control", "no-store");
  if (source) {
    res.cookies.set(SOURCE_COOKIE, `${songId}:${source}`, {
      maxAge: 7 * 24 * 3600,
      path: "/",
      sameSite: "lax",
      secure: origin.startsWith("https:"),
      httpOnly: false,   // the player reads it to tag the play (phase 5); it holds no personal data
    });
  }
  return res;
}
