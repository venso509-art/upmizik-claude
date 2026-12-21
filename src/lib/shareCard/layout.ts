// Layout of the share images (vertical clip/still 1080x1920 and OG 1200x630).
// Pure functions, no React: the image routes, the ffmpeg worker and the tests all use them.
import { GEIST_WIDTHS } from "./geistWidths.ts";

export type Weight = 500 | 800;
export type Box = { x: number; y: number; w: number; h: number };

export const STORY = { w: 1080, h: 1920 } as const;
export const OG = { w: 1200, h: 630 } as const;

// TikTok draws its buttons on the right and the caption at the bottom:
// nothing important goes in the bottom 20% or the right 15% of the vertical frame.
export const SAFE = { left: 80, top: 120, right: Math.floor(STORY.w * 0.85), bottom: Math.floor(STORY.h * 0.8) } as const;

const AVG = { 500: 560, 800: 620 } as const;   // unknown characters (emoji, other scripts)

// Width of a text in pixels at a font size, with 2% of margin for the renderer
export function textWidth(text: string, size: number, weight: Weight, letterSpacingEm = 0): number {
  const table = GEIST_WIDTHS[weight];
  let units = 0;
  let n = 0;
  for (const ch of Array.from(text)) {
    units += table[ch.codePointAt(0) ?? 0] ?? AVG[weight];
    n++;
  }
  return ((units / 1000) * size + letterSpacingEm * size * Math.max(n - 1, 0)) * 1.02;
}

// Greedy word wrap. A word longer than the line is cut by characters.
function wrap(text: string, size: number, weight: Weight, maxWidth: number, ls: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (textWidth(next, size, weight, ls) <= maxWidth) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    let rest = word;
    while (textWidth(rest, size, weight, ls) > maxWidth) {
      const chars = Array.from(rest);
      let cut = chars.length - 1;
      while (cut > 1 && textWidth(chars.slice(0, cut).join(""), size, weight, ls) > maxWidth) cut--;
      lines.push(chars.slice(0, cut).join(""));
      rest = chars.slice(cut).join("");
    }
    line = rest;
  }
  if (line) lines.push(line);
  return lines;
}

// Cut a line and add "…" so that it fits
function ellipsize(line: string, size: number, weight: Weight, maxWidth: number, ls: number): string {
  const chars = Array.from(line.trimEnd());
  while (chars.length && textWidth(chars.join("") + "…", size, weight, ls) > maxWidth) chars.pop();
  return chars.join("").trimEnd() + "…";
}

export type FitOptions = {
  maxWidth: number;
  maxSize: number;
  minSize: number;
  maxLines: number;
  weight: Weight;
  letterSpacingEm?: number;
  step?: number;
};
export type Fit = { size: number; lines: string[]; truncated: boolean };

// Long titles: first shrink on one line, then wrap (up to maxLines), then cut with "…".
export function fitText(raw: string, o: FitOptions): Fit {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) return { size: o.maxSize, lines: [""], truncated: false };
  const ls = o.letterSpacingEm ?? 0;
  const step = o.step ?? 2;
  for (let lines = 1; lines <= o.maxLines; lines++) {
    for (let size = o.maxSize; size >= o.minSize; size -= step) {
      const wrapped = wrap(text, size, o.weight, o.maxWidth, ls);
      if (wrapped.length <= lines) return { size, lines: wrapped, truncated: false };
    }
  }
  const wrapped = wrap(text, o.minSize, o.weight, o.maxWidth, ls);
  const kept = wrapped.slice(0, o.maxLines);
  kept[kept.length - 1] = ellipsize(`${kept[kept.length - 1]} ${wrapped.slice(o.maxLines).join(" ")}`, o.minSize, o.weight, o.maxWidth, ls);
  return { size: o.minSize, lines: kept, truncated: true };
}

// ---------- the vertical frame ----------
export const STORY_TITLE = { maxSize: 88, minSize: 58, maxLines: 2, weight: 800 as const, letterSpacingEm: -0.03 };
export const STORY_ARTIST = { maxSize: 46, minSize: 34, maxLines: 1, weight: 500 as const };

export type StoryLayout = {
  logo: Box;
  cover: Box;
  title: Fit & { box: Box; lineHeight: number };
  artist: Fit & { box: Box };
  bar: Box;
  times: Box;
};

// Everything is centered on the frame. The widest centered column that keeps out of
// TikTok's right zone is 2 x (SAFE.right - center) = 756 px (x 162 ... 918).
export const CENTER_W = 2 * (SAFE.right - STORY.w / 2);
const CENTER_X = STORY.w / 2 - CENTER_W / 2;

export function storyLayout(title: string, artist: string): StoryLayout {
  const coverSize = 720;
  const coverX = (STORY.w - coverSize) / 2;
  const t = fitText(title, { maxWidth: CENTER_W, ...STORY_TITLE });
  const lineHeight = Math.round(t.size * 1.04);
  const a = fitText(artist, { maxWidth: CENTER_W, ...STORY_ARTIST });
  const artistH = Math.round(a.size * 1.2);

  // Heights of the stacked block, then center it vertically in the safe area
  const logoH = 88, gapCover = 64, gapTitle = 64, gapArtist = 16, gapBar = 44, barH = 10, gapTimes = 16, timesH = 36;
  const total = logoH + gapCover + coverSize + gapTitle + lineHeight * t.lines.length + gapArtist + artistH + gapBar + barH + gapTimes + timesH;
  let y = SAFE.top + Math.max(0, Math.round((SAFE.bottom - SAFE.top - total) / 2));

  const logo = { x: CENTER_X, y, w: CENTER_W, h: logoH };
  y += logoH + gapCover;
  const cover = { x: coverX, y, w: coverSize, h: coverSize };
  y += coverSize + gapTitle;
  const titleBox = { x: CENTER_X, y, w: CENTER_W, h: lineHeight * t.lines.length };
  y += titleBox.h + gapArtist;
  const artistBox = { x: CENTER_X, y, w: CENTER_W, h: artistH };
  y += artistH + gapBar;
  const bar = { x: coverX, y, w: coverSize, h: barH };
  y += barH + gapTimes;
  const times = { x: coverX, y, w: coverSize, h: timesH };
  return { logo, cover, title: { ...t, box: titleBox, lineHeight }, artist: { ...a, box: artistBox }, bar, times };
}

// End card (last 3 s of the clip): logo, "Al koute mizik sa a sou", then the site in citron. Centered.
export const END_HEADLINE = { maxSize: 96, minSize: 64, maxLines: 2, weight: 800 as const, letterSpacingEm: -0.03 };
export const END_SITE = { maxSize: 92, minSize: 56, maxLines: 1, weight: 800 as const, letterSpacingEm: -0.02 };
export function endLayout(headline: string, site: string) {
  const h = fitText(headline, { maxWidth: CENTER_W, ...END_HEADLINE });
  const lineHeight = Math.round(h.size * 1.04);
  const l = fitText(site, { maxWidth: CENTER_W, ...END_SITE });
  const siteH = Math.round(l.size * 1.25);
  const logoSize = 140, gapHead = 64, gapSite = 24;
  const total = logoSize + gapHead + lineHeight * h.lines.length + gapSite + siteH;
  let y = SAFE.top + Math.round((SAFE.bottom - SAFE.top - total) / 2);
  const logo = { x: (STORY.w - logoSize) / 2, y, w: logoSize, h: logoSize };
  y += logoSize + gapHead;
  const headBox = { x: CENTER_X, y, w: CENTER_W, h: lineHeight * h.lines.length };
  y += headBox.h + gapSite;
  const linkBox = { x: CENTER_X, y, w: CENTER_W, h: siteH };
  return { logo, headline: { ...h, box: headBox, lineHeight }, link: { ...l, box: linkBox } };
}

// ---------- the OG card (1200x630) ----------
export function ogLayout(title: string, artist: string) {
  const cover = { x: 72, y: 72, w: 486, h: 486 };
  const x = cover.x + cover.w + 64;
  const w = OG.w - x - 72;   // 506
  const t = fitText(title, { maxWidth: w, maxSize: 64, minSize: 40, maxLines: 3, weight: 800, letterSpacingEm: -0.03 });
  const a = fitText(artist, { maxWidth: w, maxSize: 34, minSize: 26, maxLines: 1, weight: 500 });
  return { cover, x, w, title: { ...t, lineHeight: Math.round(t.size * 1.06) }, artist: a };
}

// True when a box stays out of TikTok's bottom and right zones
export function inSafeZone(b: Box): boolean {
  return b.x >= 0 && b.y >= 0 && b.x + b.w <= SAFE.right && b.y + b.h <= SAFE.bottom;
}
