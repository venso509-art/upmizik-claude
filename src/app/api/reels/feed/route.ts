import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadReels } from "@/lib/reels";

// More reels for the feed as the viewer scrolls down.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const before = url.searchParams.get("before") ?? undefined;
  const artistId = url.searchParams.get("atis") ?? undefined;
  const hashtag = url.searchParams.get("tag") ?? undefined;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const reels = await loadReels(supabase, { userId: auth.user?.id ?? null, before, artistId, hashtag, limit: 10 });
  return NextResponse.json({ reels });
}
