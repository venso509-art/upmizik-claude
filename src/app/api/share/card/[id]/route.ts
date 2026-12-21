import { ImageResponse } from "next/og";
import { ogCard, storyCard, type StoryMode } from "@/lib/shareCard/cards";
import { OG, STORY, storyLayout } from "@/lib/shareCard/layout";
import { cardSong, cardVersion, loadShareSong, shareFonts } from "@/lib/shareCard/server";

export const runtime = "nodejs";

// Share images of a song:
//   kind=og     1200x630 link preview (any public song)
//   kind=still  1080x1920 image to download/share (sharing must be on)
//   kind=layer  transparent overlay for the video worker (sharing must be on)
//   kind=end    transparent end card for the video worker (sharing must be on)
// len=15|30 sets the times shown under the progress bar. v=<version> makes the response cacheable for long.
// Worker-only extras: bg=1 draws the blurred background behind layer/end, start=<s> sets the clip start
// shown under the bar, and the layer response carries the bar box in X-Share-Bar ("x,y,w,h").
const KINDS = new Set(["og", "still", "layer", "end"]);

export async function GET(req: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind") ?? "og";
  const len = url.searchParams.get("len") === "30" ? 30 : 15;
  const opaque = url.searchParams.get("bg") === "1";
  const startParam = url.searchParams.get("start");
  const start = startParam !== null && /^\d{1,4}$/.test(startParam) ? Math.min(Number(startParam), 7200) : null;
  if (!KINDS.has(kind)) return new Response("Bad kind", { status: 400 });

  const song = await loadShareSong(params.id);
  if (!song) return new Response("Not found", { status: 404 });
  if (kind !== "og" && !song.share_enabled) return new Response("Sharing is off for this song", { status: 403 });

  const version = cardVersion(song);
  const fresh = url.searchParams.get("v") === version;
  const [card, fonts] = await Promise.all([cardSong(song, len), shareFonts()]);
  if (start !== null) card.start = start;

  const element = kind === "og" ? ogCard(card) : storyCard(card, kind as StoryMode, undefined, opaque);
  const size = kind === "og" ? OG : STORY;
  const res = new ImageResponse(element, { width: size.w, height: size.h, fonts });

  // With the right version the image never changes (a new title/cover gives a new v): cache it for long
  res.headers.set(
    "Cache-Control",
    fresh ? "public, max-age=86400, s-maxage=604800, immutable" : "public, max-age=300, s-maxage=300",
  );
  if (kind === "layer") {
    const bar = storyLayout(card.title, card.artist).bar;
    res.headers.set("X-Share-Bar", `${bar.x},${bar.y},${bar.w},${bar.h}`);
  }
  if (kind === "still") {
    const name = `${song.title}-${song.artist}`.normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").slice(0, 60);
    if (url.searchParams.get("download") === "1") {
      res.headers.set("Content-Disposition", `attachment; filename="upmizik-${name || "song"}.png"`);
    }
  }
  return res;
}
