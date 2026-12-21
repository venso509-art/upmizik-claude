// The share images, as elements for next/og (Satori).
// Written with createElement (no JSX) so that scripts and tests can render them with plain Node too.
import { createElement as h, type ReactElement } from "react";
import { endLayout, ogLayout, storyLayout, OG, STORY, type Box } from "./layout.ts";
import { END_CARD_HEADLINE, END_CARD_SITE, formatTime } from "./text.ts";

export const INK = "#0E0E0E";
export const CARD = "#181818";
export const CITRON = "#FFD700";
export const PAPER = "#FFFFFF";
export const MIST = "#B3B3B3";

export type CardSong = {
  title: string;
  artist: string;
  coverSrc: string | null;   // data URL (jpeg/png) or null = branded placeholder
  logoSrc: string;           // data URL of /logo.jpg
  link: string;              // short link, e.g. upmizik.com/s/aB3xY7z
  start: number;             // clip start in the song (seconds)
  length: number;            // clip length (seconds)
};

const abs = (b: Box, extra: Record<string, unknown> = {}) => ({
  position: "absolute" as const, left: b.x, top: b.y, width: b.w, height: b.h, display: "flex", ...extra,
});

// Branded placeholder when the song has no cover: a big citron sound wave on the dark card
function placeholder(size: number): ReactElement {
  const bars = [0.35, 0.6, 0.9, 0.55, 1, 0.7, 0.4, 0.8, 0.5, 0.3];
  const barW = Math.round(size / 26);
  return h("div", {
    style: { width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center", gap: barW, backgroundColor: CARD },
  }, ...bars.map((v, i) => h("div", {
    key: i,
    style: { width: barW, height: Math.round(size * 0.5 * v), borderRadius: barW, backgroundColor: i % 3 === 1 ? PAPER : CITRON },
  })));
}

function coverArt(src: string | null, size: number, radius: number): ReactElement {
  return h("div", {
    style: {
      width: size, height: size, display: "flex", overflow: "hidden", borderRadius: radius,
      boxShadow: "0 40px 90px rgba(0,0,0,0.55), 0 8px 24px rgba(0,0,0,0.35)",
    },
  }, src ? h("img", { src, width: size, height: size, style: { width: size, height: size, objectFit: "cover" } }) : placeholder(size));
}

// Blurred, darkened cover filling the frame (or a dark field when there is no cover)
function backdrop(src: string | null, w: number, h0: number, dim = 0): ReactElement {
  const side = Math.max(w, h0) * 1.25;
  return h("div", { style: { position: "absolute", left: 0, top: 0, width: w, height: h0, display: "flex", backgroundColor: INK, overflow: "hidden" } },
    src
      ? h("img", {
          src, width: side, height: side,
          style: { position: "absolute", left: (w - side) / 2, top: (h0 - side) / 2, width: side, height: side, objectFit: "cover", filter: "blur(60px)", opacity: 0.9 },
        })
      : null,
    h("div", {
      style: {
        position: "absolute", left: 0, top: 0, width: w, height: h0,
        backgroundImage: dim
          ? `linear-gradient(180deg, rgba(14,14,14,${dim}) 0%, rgba(14,14,14,${dim}) 100%)`
          : "linear-gradient(180deg, rgba(14,14,14,0.55) 0%, rgba(14,14,14,0.62) 45%, rgba(14,14,14,0.86) 100%)",
      },
    }),
  );
}

// Logo + "UpMizik", centered in its box
function wordmark(logoSrc: string, b: Box, nameSize: number): ReactElement {
  return h("div", { style: abs(b, { alignItems: "center", justifyContent: "center", gap: Math.round(b.h * 0.26) }) },
    h("img", { src: logoSrc, width: b.h, height: b.h, style: { width: b.h, height: b.h, borderRadius: b.h, backgroundColor: PAPER } }),
    h("div", { style: { fontSize: nameSize, fontWeight: 800, color: PAPER, letterSpacing: "-0.02em" } }, "UpMizik"),
  );
}

function lines(texts: string[], size: number, lineHeight: number, weight: 500 | 800, color: string, ls?: string) {
  return texts.map((t, i) => h("div", {
    key: i,
    style: { display: "flex", fontSize: size, fontWeight: weight, color, lineHeight: `${lineHeight}px`, height: lineHeight, letterSpacing: ls, whiteSpace: "pre" },
  }, t));
}

export type StoryMode =
  | "still"   // the full 1080x1920 image (download, preview)
  | "layer"   // transparent overlay for the clip: everything except background and progress fill
  | "end";    // transparent overlay for the last 3 s

// opaque: draw the blurred background behind a "layer" or "end" card too (the video worker uses this)
export function storyCard(song: CardSong, mode: StoryMode, progress = 0.42, opaque = false): ReactElement {
  const root = { width: STORY.w, height: STORY.h, display: "flex", position: "relative" as const, fontFamily: "Geist" };

  if (mode === "end") {
    const e = endLayout(END_CARD_HEADLINE, END_CARD_SITE);
    return h("div", { style: root },
      opaque ? backdrop(song.coverSrc, STORY.w, STORY.h, 0.9) : null,
      h("div", { style: abs(e.logo) },
        h("img", { src: song.logoSrc, width: e.logo.w, height: e.logo.h, style: { width: e.logo.w, height: e.logo.h, borderRadius: e.logo.w, backgroundColor: PAPER } })),
      h("div", { style: abs(e.headline.box, { flexDirection: "column", alignItems: "center" }) },
        ...lines(e.headline.lines, e.headline.size, e.headline.lineHeight, 800, PAPER, "-0.03em")),
      h("div", { style: abs(e.link.box, { alignItems: "center", justifyContent: "center" }) },
        h("div", { style: { fontSize: e.link.size, fontWeight: 800, color: CITRON, letterSpacing: "-0.02em" } }, e.link.lines[0])),
    );
  }

  const l = storyLayout(song.title, song.artist);
  const end = song.start + song.length;
  return h("div", { style: root },
    mode === "still" || opaque ? backdrop(song.coverSrc, STORY.w, STORY.h) : null,
    wordmark(song.logoSrc, l.logo, 52),
    h("div", { style: abs(l.cover) }, coverArt(song.coverSrc, l.cover.w, 44)),
    h("div", { style: abs(l.title.box, { flexDirection: "column", alignItems: "center" }) },
      ...lines(l.title.lines, l.title.size, l.title.lineHeight, 800, PAPER, "-0.03em")),
    h("div", { style: abs(l.artist.box, { alignItems: "center", justifyContent: "center" }) },
      h("div", { style: { fontSize: l.artist.size, fontWeight: 500, color: MIST, whiteSpace: "pre" } }, l.artist.lines[0])),
    // progress track; in "still" mode the fill is drawn here, in the clip ffmpeg draws it
    h("div", { style: abs(l.bar, { borderRadius: l.bar.h, backgroundColor: "rgba(255,255,255,0.22)", overflow: "hidden" }) },
      mode === "still" ? h("div", { style: { width: Math.round(l.bar.w * progress), height: l.bar.h, backgroundColor: CITRON, borderRadius: l.bar.h } }) : null),
    h("div", { style: abs(l.times, { justifyContent: "space-between", alignItems: "center" }) },
      h("div", { style: { fontSize: 30, fontWeight: 500, color: MIST } }, formatTime(song.start)),
      h("div", { style: { fontSize: 30, fontWeight: 500, color: MIST } }, formatTime(end)),
    ),
  );
}

// 1200x630 link preview (Facebook, WhatsApp, X, TikTok link cards)
export function ogCard(song: CardSong): ReactElement {
  const o = ogLayout(song.title, song.artist);
  return h("div", { style: { width: OG.w, height: OG.h, display: "flex", position: "relative", fontFamily: "Geist" } },
    backdrop(song.coverSrc, OG.w, OG.h),
    h("div", { style: abs(o.cover) }, coverArt(song.coverSrc, o.cover.w, 28)),
    h("div", { style: { position: "absolute", left: o.x, top: o.cover.y, width: o.w, height: o.cover.h, display: "flex", flexDirection: "column", justifyContent: "space-between" } },
      h("div", { style: { display: "flex", alignItems: "center", gap: 16 } },
        h("img", { src: song.logoSrc, width: 56, height: 56, style: { width: 56, height: 56, borderRadius: 56, backgroundColor: PAPER } }),
        h("div", { style: { fontSize: 34, fontWeight: 800, color: PAPER, letterSpacing: "-0.02em" } }, "UpMizik")),
      h("div", { style: { display: "flex", flexDirection: "column" } },
        ...lines(o.title.lines, o.title.size, o.title.lineHeight, 800, PAPER, "-0.03em"),
        h("div", { style: { display: "flex", marginTop: 14, fontSize: o.artist.size, fontWeight: 500, color: MIST, whiteSpace: "pre" } }, o.artist.lines[0])),
      h("div", { style: { display: "flex", flexDirection: "column", gap: 18 } },
        h("div", { style: { display: "flex", width: o.w, height: 8, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.22)" } },
          h("div", { style: { width: Math.round(o.w * 0.42), height: 8, borderRadius: 8, backgroundColor: CITRON } })),
        h("div", { style: { fontSize: 28, fontWeight: 500, color: CITRON } }, song.link)),
    ),
  );
}
