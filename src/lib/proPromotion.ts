import type { SupabaseClient } from "@supabase/supabase-js";

// ===== Avantaj Pro: pwomosyon sou paj akèy la =====
// Atis Pro yo parèt pi souvan: nan sèk atis yo, nan "Atis pou dekouvri" (lè gen plas vid),
// ak nan ti notifikasyon vizitè yo. Atis ki peye Boost yo toujou rete anvan yo.
// Lòd la melanje chak èdtan, pou chak atis Pro jwenn chans pa l.

export type ProArtist = {
  id: string;
  display_name: string;
  avatar_url: string | null;
  banner_url: string | null;
  is_verified: boolean;
  featured_song_id: string | null;
};

// Melanj ki chanje chak èdtan (menm lòd pou tout moun nan menm èdtan an)
export function hourlyShuffle<T>(items: T[], key: (x: T) => string, salt = 0): T[] {
  const sorted = [...items].sort((a, b) => key(a).localeCompare(key(b)));
  let seed = (Math.floor(Date.now() / 3_600_000) + salt) >>> 0;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  for (let i = sorted.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [sorted[i], sorted[j]] = [sorted[j], sorted[i]];
  }
  return sorted;
}

export async function getProArtists(supabase: SupabaseClient, limit = 40): Promise<ProArtist[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_url, banner_url, is_verified, featured_song_id")
    .eq("role", "artist")
    .eq("status", "approved")
    .is("archived_at", null)
    .gt("pro_until", new Date().toISOString())
    .limit(limit);
  if (error || !data) return [];
  return hourlyShuffle(data as ProArtist[], (a) => a.id);
}
