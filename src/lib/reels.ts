import type { SupabaseClient } from "@supabase/supabase-js";
import { reelUrls } from "@/lib/bunny";

export type Reel = {
  id: string;
  title: string;
  hashtags: string[];
  hls: string;
  poster: string;
  width: number | null;
  height: number | null;
  likeCount: number;
  commentCount: number;
  shareCount: number;
  liked: boolean;
  artistId: string;
  artistName: string;
  artistAvatar: string | null;
  artistVerified: boolean;
  createdAt: string;
};

type Row = {
  id: string;
  title: string;
  hashtags: string[];
  bunny_video_id: string;
  width: number | null;
  height: number | null;
  like_count: number;
  comment_count: number;
  share_count: number;
  artist_id: string;
  created_at: string;
  profiles: { display_name: string; avatar_url: string | null; is_verified: boolean | null } | null;
};

const SELECT =
  "id, title, hashtags, bunny_video_id, width, height, like_count, comment_count, share_count, artist_id, created_at, profiles!reels_artist_id_fkey(display_name, avatar_url, is_verified)";

// Ready, visible reels, newest first. Optionally only one artist's, or only one hashtag.
export async function loadReels(
  supabase: SupabaseClient,
  opts: { userId: string | null; artistId?: string; hashtag?: string; before?: string; limit?: number; first?: string | null },
): Promise<Reel[]> {
  let q = supabase
    .from("reels")
    .select(SELECT)
    .eq("status", "ready")
    .is("hidden_at", null)
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 20);
  if (opts.artistId) q = q.eq("artist_id", opts.artistId);
  if (opts.hashtag) q = q.contains("hashtags", [opts.hashtag.toLowerCase()]);
  if (opts.before) q = q.lt("created_at", opts.before);
  const { data } = await q.returns<Row[]>();
  let rows = data ?? [];

  // A shared link (?r=...) opens on that reel first
  if (opts.first && !rows.some((r) => r.id === opts.first)) {
    const { data: one } = await supabase
      .from("reels")
      .select(SELECT)
      .eq("id", opts.first)
      .eq("status", "ready")
      .is("hidden_at", null)
      .maybeSingle<Row>();
    if (one) rows = [one, ...rows];
  } else if (opts.first) {
    rows = [...rows.filter((r) => r.id === opts.first), ...rows.filter((r) => r.id !== opts.first)];
  }

  let liked = new Set<string>();
  if (opts.userId && rows.length) {
    const { data: mine } = await supabase
      .from("reel_likes")
      .select("reel_id")
      .eq("user_id", opts.userId)
      .in("reel_id", rows.map((r) => r.id));
    liked = new Set((mine ?? []).map((m: { reel_id: string }) => m.reel_id));
  }

  return rows.flatMap((r) => {
    const urls = reelUrls(r.bunny_video_id);
    if (!urls) return [];
    return [
      {
        id: r.id,
        title: r.title,
        hashtags: r.hashtags ?? [],
        hls: urls.hls,
        poster: urls.poster,
        width: r.width,
        height: r.height,
        likeCount: r.like_count,
        commentCount: r.comment_count,
        shareCount: r.share_count,
        liked: liked.has(r.id),
        artistId: r.artist_id,
        artistName: r.profiles?.display_name ?? "Atis",
        artistAvatar: r.profiles?.avatar_url ?? null,
        artistVerified: !!r.profiles?.is_verified,
        createdAt: r.created_at,
      },
    ];
  });
}
