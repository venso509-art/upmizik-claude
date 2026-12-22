import type { SupabaseClient } from "@supabase/supabase-js";
import type { Track } from "@/components/player/PlayerProvider";
import { SONG_SELECT, toTrack, type SongRow } from "@/lib/songs";

// plays = chif "ekout" piblik la (tout koute yo). Klasman an li menm sèvi ak moun inik + stream.
export type TopEntry = { position: number; track: Track; plays: number };

// Top 3 admin nan chwazi a. Si li vid, nou pran 3 mizik ki pi koute yo otomatikman.
export async function getTop3(supabase: SupabaseClient): Promise<{ entries: TopEntry[]; auto: boolean }> {
  const { data: picked } = await supabase
    .from("top_songs")
    .select(`position, song:songs(${SONG_SELECT}, archived_at)`)
    .order("position")
    .returns<{ position: number; song: (SongRow & { archived_at: string | null }) | null }[]>();

  // Admin nan wè mizik achive yo tou (RLS), kidonk nou retire yo isit la
  const chosen = (picked ?? []).filter((r): r is { position: number; song: SongRow & { archived_at: null } } => r.song !== null && !r.song.archived_at);
  if (chosen.length > 0) {
    return {
      auto: false,
      entries: chosen.map((r) => ({ position: r.position, track: toTrack(supabase, r.song), plays: Number(r.song.listen_count) })),
    };
  }

  // Otomatik: menm règ ak Top 10 la (total ekout + stream)
  const ranked = await rankedSongs(supabase, [], 3);
  return {
    auto: true,
    entries: ranked.map((r, i) => ({ position: i + 1, track: r.track, plays: r.track.playCount ?? 0 })),
  };
}

// Chante yo nan lòd TOTAL ekout + stream (fonksyon SQL top10_songs). total = chif klasman an.
async function rankedSongs(supabase: SupabaseClient, excludeIds: string[], limit: number) {
  const { data: ranked } = await supabase.rpc("top10_songs", { p_exclude: excludeIds, p_limit: limit });
  const order = (ranked ?? []) as { song_id: string; plays: number; streams: number; score: number }[];
  if (order.length === 0) return [];
  const { data: rows } = await supabase
    .from("songs")
    .select(SONG_SELECT)
    .in("id", order.map((r) => r.song_id))
    .is("archived_at", null)
    .returns<SongRow[]>();
  const byId = new Map((rows ?? []).map((s) => [s.id, s]));
  return order.flatMap((r) => {
    const s = byId.get(r.song_id);
    return s ? [{ track: toTrack(supabase, s), plays: Number(r.plays), streams: Number(r.streams), total: Number(r.score) }] : [];
  });
}

export type Top10Entry = { rank: number; track: Track; plays: number; streams: number; total: number };

// Top 10 otomatik (#4 a #13): total ekout + stream, san Top 3 a
export async function getTop10(supabase: SupabaseClient, excludeIds: string[]): Promise<Top10Entry[]> {
  const ranked = await rankedSongs(supabase, excludeIds, 10);
  return ranked.map((r, i) => ({ rank: i + 4, ...r }));
}
