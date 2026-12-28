import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { bunnyConfig, createBunnyVideo, deleteBunnyVideo, runReelCleanup, tusCredentials } from "@/lib/bunny";

// Start a reel: create the video on Bunny, record it (Pro artists only, checked in the DB),
// and hand the browser short-lived credentials to upload the file straight to Bunny.
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== new URL(request.url).host) {
    return NextResponse.json({ error: "Demann sa a pa soti sou UpMizik." }, { status: 403 });
  }
  const cfg = bunnyConfig();
  if (!cfg) return NextResponse.json({ error: "Reels yo poko disponib." }, { status: 503 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Konekte pou w mete yon reel." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { title?: unknown; hashtags?: unknown } | null;
  const title = typeof body?.title === "string" ? body.title.replace(/\s+/g, " ").trim().slice(0, 150) : "";
  const hashtags = Array.isArray(body?.hashtags) ? body.hashtags.filter((h): h is string => typeof h === "string").slice(0, 10) : [];
  if (!title) return NextResponse.json({ error: "Mete yon tit." }, { status: 400 });

  let videoId: string;
  try {
    videoId = await createBunnyVideo(cfg, title);
  } catch {
    return NextResponse.json({ error: "Nou pa rive prepare videyo a. Eseye ankò." }, { status: 502 });
  }

  const { data: reelId, error } = await supabase.rpc("reel_create", {
    p_secret: cfg.secret,
    p_video_id: videoId,
    p_title: title,
    p_hashtags: hashtags,
  });
  if (error || !reelId) {
    await deleteBunnyVideo(cfg, videoId);
    const known = error?.message && !/permission|secret/i.test(error.message);
    return NextResponse.json({ error: known ? error!.message : "Nou pa rive kreye reel la." }, { status: 400 });
  }

  await runReelCleanup(supabase, cfg);
  return NextResponse.json({ reelId, upload: tusCredentials(cfg, videoId) });
}
