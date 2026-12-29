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
  viewCount: number;
  trimStart: number | null;
  trimEnd: number | null;
  liked: boolean;
  following: boolean;
  songId: string | null; // a song by this artist, for "Listen on UpMizik"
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
  view_count: number;
  cover_path: string | null;
  trim_start: number | string | null;
  trim_end: number | string | null;
  artist_id: string;
  song_id: string | null;
  created_at: string;
  profiles: { display_name: string; avatar_url: string | null; is_verified: boolean | null; featured_song_id: string | null } | null;
};

const SELECT =
  "id, title, hashtags, bunny_video_id, width, height, like_count, comment_count, share_count, view_count, cover_path, trim_start, trim_end, artist_id, song_id, created_at, profiles!reels_artist_id_fkey(display_name, avatar_url, is_verified, featured_song_id)";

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

  const artistIds = [...new Set(rows.map((r) => r.artist_id))];
  const [likesRes, followsRes, songsRes] = await Promise.all([
    opts.userId && rows.length
      ? supabase.from("reel_likes").select("reel_id").eq("user_id", opts.userId).in("reel_id", rows.map((r) => r.id))
      : Promise.resolve({ data: [] as { reel_id: string }[] }),
    opts.userId && artistIds.length
      ? supabase.from("artist_follows").select("artist_id").eq("follower_id", opts.userId).in("artist_id", artistIds)
      : Promise.resolve({ data: [] as { artist_id: string }[] }),
    artistIds.length
      ? supabase.from("songs").select("id, artist_id").in("artist_id", artistIds).is("archived_at", null).order("listen_count", { ascending: false }).limit(500)
      : Promise.resolve({ data: [] as { id: string; artist_id: string }[] }),
  ]);
  const liked = new Set(((likesRes.data ?? []) as { reel_id: string }[]).map((m) => m.reel_id));
  const following = new Set(((followsRes.data ?? []) as { artist_id: string }[]).map((m) => m.artist_id));
  // Songs that can still be played, and each artist's most listened one
  const playable = new Set<string>();
  const topSong = new Map<string, string>();
  for (const s of (songsRes.data ?? []) as { id: string; artist_id: string }[]) {
    playable.add(s.id);
    if (!topSong.has(s.artist_id)) topSong.set(s.artist_id, s.id);
  }
  // The song the artist picked for this reel, else their featured song, else their most listened
  const songFor = (r: Row) =>
    [r.song_id, r.profiles?.featured_song_id].find((id): id is string => !!id && playable.has(id)) ?? topSong.get(r.artist_id) ?? null;
  const num = (v: number | string | null) => (v === null || v === undefined ? null : Number(v));

  return rows.flatMap((r) => {
    const urls = reelUrls(r.bunny_video_id);
    if (!urls) return [];
    return [
      {
        id: r.id,
        title: r.title,
        hashtags: r.hashtags ?? [],
        hls: urls.hls,
        poster: r.cover_path ? supabase.storage.from("covers").getPublicUrl(r.cover_path).data.publicUrl : urls.poster,
        width: r.width,
        height: r.height,
        likeCount: r.like_count,
        commentCount: r.comment_count,
        shareCount: r.share_count,
        viewCount: r.view_count ?? 0,
        trimStart: num(r.trim_start),
        trimEnd: num(r.trim_end),
        liked: liked.has(r.id),
        following: following.has(r.artist_id),
        songId: songFor(r),
        artistId: r.artist_id,
        artistName: r.profiles?.display_name ?? "Atis",
        artistAvatar: r.profiles?.avatar_url ?? null,
        artistVerified: !!r.profiles?.is_verified,
        createdAt: r.created_at,
      },
    ];
  });
}
