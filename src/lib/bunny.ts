// Server-only module (uses node:crypto and the Bunny API key).
import { createHash } from "node:crypto";

// Bunny Stream: where reel videos live. The API key never leaves the server.
// Env (Coolify): BUNNY_STREAM_LIBRARY_ID, BUNNY_STREAM_CDN_HOST, BUNNY_STREAM_API_KEY, REELS_SECRET.

const API = "https://video.bunnycdn.com";

export const REEL_MAX_SECONDS = 60; // what fans see (the trimmed part)
export const REEL_MAX_SOURCE_SECONDS = 180; // the uploaded file
export const REEL_MAX_BYTES = 500 * 1024 * 1024;

export function bunnyConfig() {
  const libraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim();
  const cdnHost = process.env.BUNNY_STREAM_CDN_HOST?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const apiKey = process.env.BUNNY_STREAM_API_KEY?.trim();
  const secret = process.env.REELS_SECRET?.trim();
  if (!libraryId || !cdnHost || !apiKey || !secret) return null;
  return { libraryId, cdnHost, apiKey, secret };
}

// Public playback addresses (only need the CDN host)
export function reelUrls(videoId: string) {
  const host = process.env.BUNNY_STREAM_CDN_HOST?.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!host) return null;
  return {
    hls: `https://${host}/${videoId}/playlist.m3u8`,
    poster: `https://${host}/${videoId}/thumbnail.jpg`,
  };
}

type Cfg = NonNullable<ReturnType<typeof bunnyConfig>>;

export async function createBunnyVideo(cfg: Cfg, title: string): Promise<string> {
  const res = await fetch(`${API}/library/${cfg.libraryId}/videos`, {
    method: "POST",
    headers: { AccessKey: cfg.apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ title: title.slice(0, 150) }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`bunny create ${res.status}`);
  const data = (await res.json()) as { guid?: string };
  if (!data.guid) throw new Error("bunny create: no guid");
  return data.guid;
}

export type BunnyVideo = { status: number; length: number; width: number; height: number; encodeProgress: number; storageSize: number };

export async function getBunnyVideo(cfg: Cfg, videoId: string): Promise<BunnyVideo | null> {
  const res = await fetch(`${API}/library/${cfg.libraryId}/videos/${encodeURIComponent(videoId)}`, {
    headers: { AccessKey: cfg.apiKey, Accept: "application/json" },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`bunny get ${res.status}`);
  return (await res.json()) as BunnyVideo;
}

// true once the video is gone (deleted now, or already missing)
export async function deleteBunnyVideo(cfg: Cfg, videoId: string): Promise<boolean> {
  const res = await fetch(`${API}/library/${cfg.libraryId}/videos/${encodeURIComponent(videoId)}`, {
    method: "DELETE",
    headers: { AccessKey: cfg.apiKey },
    cache: "no-store",
  }).catch(() => null);
  return !!res && (res.ok || res.status === 404);
}

// Lets the browser upload one video straight to Bunny (TUS) for a short time,
// without ever seeing the API key.
export function tusCredentials(cfg: Cfg, videoId: string, validSeconds = 2 * 3600) {
  const expire = Math.floor(Date.now() / 1000) + validSeconds;
  const signature = createHash("sha256").update(`${cfg.libraryId}${cfg.apiKey}${expire}${videoId}`).digest("hex");
  return { endpoint: `${API}/tusupload`, libraryId: cfg.libraryId, videoId, expire, signature };
}

// Delete videos the DB queued for removal (deleted accounts, uploads stuck for 24 h).
// Called now and then from the reels routes; never blocks the request on failure.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function runReelCleanup(supabase: { rpc: (...args: any[]) => any }, cfg: Cfg) {
  try {
    const { data } = await supabase.rpc("reel_cleanup_take", { p_secret: cfg.secret });
    const ids = Array.isArray(data) ? (data as unknown[]).filter((x): x is string => typeof x === "string") : [];
    const results = await Promise.all(ids.map(async (id) => ((await deleteBunnyVideo(cfg, id)) ? id : null)));
    const done = results.filter((x): x is string => !!x);
    // Only confirmed deletions leave the queue; the rest come back in 15 minutes
    if (done.length) await supabase.rpc("reel_cleanup_done", { p_secret: cfg.secret, p_ids: done });
  } catch {
    // try again next time
  }
}

// Bunny status codes: 4 = finished; 5 = error; 6 = upload failed
export const BUNNY_FINISHED = 4;
export const BUNNY_FAILED = [5, 6];
