import { tk } from "@/lib/i18n/core";
// ===== Piblikasyon: Single, EP, Mixtape, Album (migration 20261127000000_releases.sql) =====
export type ReleaseKind = "ep" | "mixtape" | "album" | "demo"; // demo: migration 20270101000011
export type ReleaseChoice = "single" | ReleaseKind;

export const RELEASE_LABELS: Record<ReleaseChoice, { label: string; icon: string; hint: string }> = {
  single: { label: "Single", icon: "🎵", hint: tk("Yon chante pou kont li") },
  ep: { label: "EP", icon: "💽", hint: tk("3 a 6 chante") },
  mixtape: { label: "Mixtape", icon: "📼", hint: tk("Yon seri chante") },
  album: { label: "Album", icon: "💿", hint: tk("Yon pwojè konplè") },
  demo: { label: "Demo", icon: "🎙️", hint: tk("Chante pou fè tande") },
};

export type Release = { id: string; title: string; kind: ReleaseKind; artist_id: string; created_at: string };

export function releaseLabel(kind: ReleaseKind) {
  const l = RELEASE_LABELS[kind];
  return `${l.icon} ${l.label}`;
}
