import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fromOurSite } from "@/lib/siteOrigin";
import { bunnyConfig, createBunnyVideo, deleteBunnyVideo, runReelCleanup, tusCredentials } from "@/lib/bunny";

// Start a reel: create the video on Bunny, record it (Pro artists only, checked in the DB),
// and hand the browser short-lived credentials to upload the file straight to Bunny.
export async function POST(request: Request) {
  if (!fromOurSite(request)) {
    return NextResponse.json({ error: "Demann sa a pa soti sou UpMizik." }, { status: 403 });
  }
  const cfg = bunnyConfig();
  if (!cfg) return NextResponse.json({ error: "Reels yo poko disponib." }, { status: 503 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "Konekte pou w mete yon reel." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as {
    title?: unknown;
    hashtags?: unknown;
    rights?: unknown;
    coverPath?: unknown;
    trimStart?: unknown;
    trimEnd?: unknown;
    songId?: unknown;
  } | null;
  const title = typeof body?.title === "string" ? body.title.replace(/\s+/g, " ").trim().slice(0, 150) : "";
  const hashtags = Array.isArray(body?.hashtags) ? body.hashtags.filter((h): h is string => typeof h === "string").slice(0, 10) : [];
  if (!title) return NextResponse.json({ error: "Mete yon tit." }, { status: 400 });
  if (body?.rights !== true) return NextResponse.json({ error: "Konfime ou gen dwa sou videyo a ak mizik li." }, { status: 400 });
  const coverPath = typeof body?.coverPath === "string" ? body.coverPath : null;
  const songId = typeof body?.songId === "string" && /^[0-9a-f-]{36}$/i.test(body.songId) ? body.songId : null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10) / 10 : null);
  const trimStart = num(body?.trimStart);
  const trimEnd = num(body?.trimEnd);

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
    p_rights: true,
    p_cover_path: coverPath,
    p_trim_start: trimStart,
    p_trim_end: trimEnd,
    p_song_id: songId,
  });
  if (error || !reelId) {
    await deleteBunnyVideo(cfg, videoId);
    const known = error?.message && !/permission|secret/i.test(error.message);
    return NextResponse.json({ error: known ? error!.message : "Nou pa rive kreye reel la." }, { status: 400 });
  }

  await runReelCleanup(supabase, cfg);
  return NextResponse.json({ reelId, upload: tusCredentials(cfg, videoId) });
}
