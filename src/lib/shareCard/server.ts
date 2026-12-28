import { displayTitle } from "@/lib/displayTitle";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { createClient as createPublicClient } from "@supabase/supabase-js";
import { supabaseEnv } from "@/lib/supabase/env";
import type { CardSong } from "./cards.ts";
import { clipStart, shortLinkDisplay } from "./text.ts";

// Cookieless client (anonymous): images are the same for everyone and can be cached
export function publicClient() {
  const { url, key } = supabaseEnv();
  return createPublicClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID_RE.test(s);

export type ShareSongRow = {
  id: string;
  title: string;
  cover_path: string | null;
  duration_seconds: number | null;
  highlight_start_seconds: number | null;
  share_slug: string;
  share_enabled: boolean;
  artist: string;
};

// A public song (RLS hides archived songs and archived artists)
export async function loadShareSong(id: string): Promise<ShareSongRow | null> {
  if (!isUuid(id)) return null;
  const { data } = await publicClient()
    .from("songs")
    .select("id, title, cover_path, duration_seconds, highlight_start_seconds, share_slug, share_enabled, profiles!songs_artist_id_fkey(display_name)")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const p = data.profiles as { display_name: string } | { display_name: string }[] | null;
  const artist = (Array.isArray(p) ? p[0] : p)?.display_name ?? "UpMizik";
  const { profiles: _drop, ...rest } = data as typeof data & { profiles: unknown };
  void _drop;
  return { ...(rest as Omit<ShareSongRow, "artist">), artist };
}

// Changes when anything drawn on the images changes (used as ?v= so caches refresh)
export function cardVersion(s: Pick<ShareSongRow, "title" | "artist" | "cover_path" | "highlight_start_seconds" | "share_slug">): string {
  return createHash("sha256")
    .update([s.title, s.artist, s.cover_path ?? "", s.highlight_start_seconds ?? "", s.share_slug, "d2"].join("|"))
    .digest("hex")
    .slice(0, 12);
}

const PUBLIC_DIR = path.join(process.cwd(), "public");
let fontsCache: Promise<{ name: string; data: Buffer; weight: 500 | 800; style: "normal" }[]> | null = null;
let logoCache: Promise<string> | null = null;

export function shareFonts() {
  fontsCache ??= Promise.all(
    ([500, 800] as const).map(async (weight) => ({
      name: "Geist",
      data: await readFile(path.join(PUBLIC_DIR, "fonts", "share", `geist-latin-${weight}.woff`)),
      weight,
      style: "normal" as const,
    })),
  );
  return fontsCache;
}

function logoSrc() {
  logoCache ??= readFile(path.join(PUBLIC_DIR, "logo.jpg")).then((b) => `data:image/jpeg;base64,${b.toString("base64")}`);
  return logoCache;
}

const MAX_COVER_BYTES = 6 * 1024 * 1024;

// Cover as a data URL; null (= branded placeholder) when missing, too big, not jpeg/png or too slow
async function coverSrc(coverPath: string | null): Promise<string | null> {
  if (!coverPath) return null;
  try {
    const url = publicClient().storage.from("covers").getPublicUrl(coverPath).data.publicUrl;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (type !== "image/jpeg" && type !== "image/png") return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_COVER_BYTES) return null;
    return `data:${type};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function cardSong(s: ShareSongRow, length: number): Promise<CardSong> {
  const [cover, logo] = await Promise.all([coverSrc(s.cover_path), logoSrc()]);
  return {
    title: displayTitle(s.title),
    artist: s.artist,
    coverSrc: cover,
    logoSrc: logo,
    link: shortLinkDisplay(s.share_slug),
    start: clipStart(s.duration_seconds, s.highlight_start_seconds, length),
    length,
  };
}
