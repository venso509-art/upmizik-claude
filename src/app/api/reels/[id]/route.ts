import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  BUNNY_FAILED,
  BUNNY_FINISHED,
  REEL_MAX_BYTES,
  REEL_MAX_SOURCE_SECONDS,
  bunnyConfig,
  deleteBunnyVideo,
  getBunnyVideo,
  runReelCleanup,
} from "@/lib/bunny";

type Ctx = { params: Promise<{ id: string }> };

function sameSite(request: Request) {
  const origin = request.headers.get("origin");
  return !origin || new URL(origin).host === new URL(request.url).host;
}

// The artist's page asks "is my reel ready?": we check Bunny, then record the answer.
export async function POST(request: Request, { params }: Ctx) {
  if (!sameSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;
  const cfg = bunnyConfig();
  if (!cfg) return NextResponse.json({ error: "Reels yo poko disponib." }, { status: 503 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { data: reel } = await supabase
    .from("reels")
    .select("id, artist_id, bunny_video_id, status")
    .eq("id", id)
    .maybeSingle<{ id: string; artist_id: string; bunny_video_id: string; status: string }>();
  if (!reel || reel.artist_id !== auth.user.id) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (reel.status === "ready" || reel.status === "failed") return NextResponse.json({ status: reel.status });

  const video = await getBunnyVideo(cfg, reel.bunny_video_id).catch(() => undefined);
  if (video === undefined) return NextResponse.json({ status: reel.status, progress: 0 });

  const setStatus = (status: string, v?: { length: number; width: number; height: number }) =>
    supabase.rpc("reel_set_status", {
      p_secret: cfg.secret,
      p_reel: reel.id,
      p_status: status,
      p_duration: v ? Math.round(v.length) : null,
      p_width: v?.width ?? null,
      p_height: v?.height ?? null,
    });

  if (!video || BUNNY_FAILED.includes(video.status)) {
    await setStatus("failed");
    return NextResponse.json({ status: "failed", error: "Videyo a pa rive prepare. Eseye voye l ankò." });
  }
  if (video.storageSize > REEL_MAX_BYTES * 1.1) {
    await setStatus("failed");
    await deleteBunnyVideo(cfg, reel.bunny_video_id);
    return NextResponse.json({ status: "failed", error: "Videyo a twò gwo. Maksimòm: 500 MB." });
  }
  if (video.status === BUNNY_FINISHED) {
    if (Math.round(video.length) > REEL_MAX_SOURCE_SECONDS || video.length < 1 || video.storageSize > REEL_MAX_BYTES * 1.1) {
      await setStatus("failed");
      await deleteBunnyVideo(cfg, reel.bunny_video_id);
      return NextResponse.json({ status: "failed", error: "Videyo a dwe dire 3 minit oswa mwens." });
    }
    await runReelCleanup(supabase, cfg);
    const { error } = await setStatus("ready", video);
    if (error) return NextResponse.json({ status: "processing", progress: 100 });
    return NextResponse.json({ status: "ready" });
  }
  if (reel.status === "uploading" && video.status >= 1) await setStatus("processing");
  return NextResponse.json({ status: "processing", progress: video.encodeProgress ?? 0 });
}

// Delete a reel (its artist or an admin), then the video on Bunny.
export async function DELETE(request: Request, { params }: Ctx) {
  if (!sameSite(request)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const { id } = await params;
  const cfg = bunnyConfig();
  if (!cfg) return NextResponse.json({ error: "Reels yo poko disponib." }, { status: 503 });
  const supabase = await createClient();
  const { data: row } = await supabase.from("reels").select("cover_path").eq("id", id).maybeSingle<{ cover_path: string | null }>();
  const { data: videoId, error } = await supabase.rpc("reel_delete", { p_secret: cfg.secret, p_reel: id });
  if (error) return NextResponse.json({ error: "Nou pa rive efase reel la." }, { status: 400 });
  if (typeof videoId === "string" && (await deleteBunnyVideo(cfg, videoId))) {
    await supabase.rpc("reel_cleanup_done", { p_secret: cfg.secret, p_ids: [videoId] });
  }
  // The artist's own cover image (an admin can't remove files from an artist's folder)
  if (row?.cover_path) await supabase.storage.from("covers").remove([row.cover_path]);
  return NextResponse.json({ ok: true });
}
