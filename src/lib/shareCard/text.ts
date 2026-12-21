// Texts and rules for sharing a song (short links, captions, clip start).
// The clip start rule is the same as public.share_clip_start() in migration 038.

export const SHARE_SOURCES = ["tiktok", "instagram", "whatsapp", "facebook", "other"] as const;
export type ShareSource = (typeof SHARE_SOURCES)[number];

export const SITE_HOST = "upmizik.com";
export const SITE_URL = "https://www.upmizik.com";

// End card of the share video
export const END_CARD_HEADLINE = "Al koute mizik sa a sou";
export const END_CARD_SITE = "www.upmizik.com";

// Cookie set by /s/<slug>?src=...: "<song id>:<source>", read by the player to tag plays
export const SOURCE_COOKIE = "um_src";

export function normalizeSource(raw: string | null | undefined): ShareSource | null {
  const s = (raw ?? "").trim().toLowerCase();
  if (!s) return null;
  return (SHARE_SOURCES as readonly string[]).includes(s) ? (s as ShareSource) : "other";
}

// The source to send with a play: only when the cookie was set for this same song.
// cookieHeader is document.cookie ("a=1; um_src=<song id>%3Atiktok; ...").
export function sourceFromCookie(cookieHeader: string, songId: string): ShareSource | null {
  const prefix = `${SOURCE_COOKIE}=`;
  const raw = cookieHeader.split(/;\s*/).find((c) => c.startsWith(prefix));
  if (!raw) return null;
  let value = raw.slice(prefix.length);
  try {
    value = decodeURIComponent(value);
  } catch {
    return null;
  }
  const cut = value.lastIndexOf(":");
  if (cut < 1 || value.slice(0, cut) !== songId) return null;
  return normalizeSource(value.slice(cut + 1));
}

const SLUG_RE = /^[A-Za-z0-9]{7}$/;
export function isShareSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}

// Short link shown in images and captions (no https, no source: short and readable)
export function shortLinkDisplay(slug: string): string {
  return `${SITE_HOST}/s/${slug}`;
}

// Full link with the source, for the share buttons
export function shortLinkUrl(slug: string, source?: ShareSource | null): string {
  return `${SITE_URL}/s/${slug}${source ? `?src=${source}` : ""}`;
}

function clean(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// "<Track title> – <Artist> · UpMizik"
export function shareTitle(title: string, artist: string): string {
  return `${clean(title)} – ${clean(artist)} · UpMizik`;
}

// "🎵 <Track title> – <Artist> | Koute l kounye a sou UpMizik.com <short link> #UpMizik #MizikAyisyen"
export function shareCaption(title: string, artist: string, link: string): string {
  return `🎵 ${clean(title)} – ${clean(artist)} | Koute l kounye a sou UpMizik.com ${link} #UpMizik #MizikAyisyen`;
}

export const CLIP_LENGTHS = [15, 30] as const;
export type ClipLength = (typeof CLIP_LENGTHS)[number];
export const END_CARD_SECONDS = 3;
export const DEFAULT_HIGHLIGHT = 30;

// Where the clip starts, in seconds
export function clipStart(duration: number | null, highlight: number | null, length: number): number {
  if (highlight != null) {
    return duration == null ? highlight : Math.max(0, Math.min(highlight, duration - length));
  }
  return duration != null && duration >= DEFAULT_HIGHLIGHT + length ? DEFAULT_HIGHLIGHT : 0;
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
