// Run with: node --test src/lib/shareCard/shareCard.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { fitText, storyLayout, endLayout, inSafeZone, textWidth, SAFE, STORY, ogLayout } from "./layout.ts";
import { clipStart, normalizeSource, shareCaption, shareTitle, shortLinkDisplay, shortLinkUrl, isShareSlug, formatTime, END_CARD_HEADLINE, END_CARD_SITE, sourceFromCookie } from "./text.ts";

const W = SAFE.right - SAFE.left;

test("the safe zone is the top-left 85% x 80% of the frame", () => {
  assert.equal(SAFE.right, 918);
  assert.equal(SAFE.bottom, 1536);
});

test("a short title stays big on one line", () => {
  const f = fitText("Lakay", { maxWidth: W, maxSize: 88, minSize: 58, maxLines: 2, weight: 800 });
  assert.equal(f.size, 88);
  assert.deepEqual(f.lines, ["Lakay"]);
});

test("a medium title shrinks before it wraps", () => {
  const title = "Lanmou nou pa gen fwontyè";
  const at88 = textWidth(title, 88, 800, -0.03);
  assert.ok(at88 > W, "needs shrinking at 88px");
  const f = fitText(title, { maxWidth: W, maxSize: 88, minSize: 58, maxLines: 2, weight: 800, letterSpacingEm: -0.03 });
  assert.equal(f.lines.length, 1);
  assert.ok(f.size < 88 && f.size >= 58);
});

test("a long title wraps to 2 lines, then ends with an ellipsis", () => {
  const two = fitText("Mwen renmen w plis pase tout bagay sou latè", { maxWidth: W, maxSize: 88, minSize: 58, maxLines: 2, weight: 800 });
  assert.equal(two.lines.length, 2);
  assert.equal(two.truncated, false);
  const long = "Yon tit ki twò long anpil anpil pou li antre nan de liy menm lè nou fè l piti nèt, se poutèt sa li fini ak twa pwen";
  const cut = fitText(long, { maxWidth: W, maxSize: 88, minSize: 58, maxLines: 2, weight: 800 });
  assert.equal(cut.lines.length, 2);
  assert.equal(cut.truncated, true);
  assert.ok(cut.lines[1].endsWith("…"));
  for (const line of cut.lines) assert.ok(textWidth(line, cut.size, 800) <= W, `fits: ${line}`);
});

test("one very long word is cut by characters, never overflowing", () => {
  const f = fitText("Supercalifragilisticexpialidociouskonpadirèk", { maxWidth: W, maxSize: 88, minSize: 58, maxLines: 2, weight: 800 });
  for (const line of f.lines) assert.ok(textWidth(line, f.size, 800) <= W);
});

test("Creole accents, special characters and emoji are measured", () => {
  for (const title of ["Kè m ap bat pou ou", "Ò Bondye! «Lapè» & “lavi”", "Fanm Lakay 🇭🇹🔥", "Rap’n’Konpa — 100% ayisyen", ""]) {
    const l = storyLayout(title, "Ti Manno & Tabou Konbo");
    assert.ok(l.title.lines.length >= 1 && l.title.lines.length <= 2, title);
    for (const line of l.title.lines) assert.ok(textWidth(line, l.title.size, 800, -0.03) <= W, `${title} fits`);
  }
});

test("every text box stays out of the TikTok zones, even for the longest texts", () => {
  const longest = "W".repeat(200);
  for (const [t, a] of [["Lakay", "Ti"], [longest, longest], ["Mwen renmen w plis pase tout bagay", "Atis Ki Gen Yon Non Long Anpil Anpil"]]) {
    const l = storyLayout(t, a);
    for (const [name, box] of Object.entries({ logo: l.logo, cover: l.cover, title: l.title.box, artist: l.artist.box, bar: l.bar, times: l.times })) {
      assert.ok(inSafeZone(box), `${name} in safe zone: ${JSON.stringify(box)}`);
    }
    const e = endLayout(END_CARD_HEADLINE, END_CARD_SITE);
    for (const box of [e.logo, e.headline.box, e.link.box]) assert.ok(inSafeZone(box), JSON.stringify(box));
  }
  assert.ok(STORY.h - SAFE.bottom === 384);
});

test("the cover, the title and the end card are centered on the frame", () => {
  const l = storyLayout("Bad Girl", "It’s Shakyy");
  const mid = (b: { x: number; w: number }) => b.x + b.w / 2;
  assert.equal(mid(l.cover), STORY.w / 2);
  assert.equal(mid(l.title.box), STORY.w / 2);
  assert.equal(mid(l.bar), STORY.w / 2);
  const e = endLayout(END_CARD_HEADLINE, END_CARD_SITE);
  assert.equal(mid(e.logo), STORY.w / 2);
  assert.deepEqual(e.link.lines, ["www.upmizik.com"]);
  // the block sits in the middle of the safe area (equal space above and below, within a pixel)
  const top = l.logo.y - SAFE.top;
  const bottom = SAFE.bottom - (l.times.y + l.times.h);
  assert.ok(Math.abs(top - bottom) <= 1, `${top} vs ${bottom}`);
});

test("the OG card text fits its column", () => {
  const o = ogLayout("Mwen renmen w plis pase tout bagay ki egziste sou latè", "Ti Manno");
  for (const line of o.title.lines) assert.ok(textWidth(line, o.title.size, 800, -0.03) <= o.w);
  assert.ok(o.x + o.w <= 1200 - 72);
});

test("clip start follows the database rule", () => {
  assert.equal(clipStart(200, null, 15), 30);
  assert.equal(clipStart(40, null, 15), 0);
  assert.equal(clipStart(8, null, 15), 0);
  assert.equal(clipStart(null, null, 30), 0);
  assert.equal(clipStart(200, 190, 15), 185);
  assert.equal(clipStart(100, 20, 30), 20);
  assert.equal(clipStart(10, 5, 30), 0);
  assert.equal(clipStart(null, 72, 15), 72);
});

test("sources are an allowlist", () => {
  assert.equal(normalizeSource(" TikTok "), "tiktok");
  assert.equal(normalizeSource("snapchat"), "other");
  assert.equal(normalizeSource(""), null);
  assert.equal(normalizeSource(null), null);
});

test("titles, captions and short links", () => {
  assert.equal(shareTitle(" Lakay  Mwen ", "Ti Manno"), "Lakay Mwen – Ti Manno · UpMizik");
  const link = shortLinkDisplay("aB3xY7z");
  assert.equal(link, "upmizik.com/s/aB3xY7z");
  assert.equal(
    shareCaption("Lakay", "Ti Manno", link),
    "🎵 Lakay – Ti Manno | Koute l kounye a sou UpMizik.com upmizik.com/s/aB3xY7z #UpMizik #MizikAyisyen",
  );
  assert.equal(shortLinkUrl("aB3xY7z", "tiktok"), "https://www.upmizik.com/s/aB3xY7z?src=tiktok");
  assert.equal(shortLinkUrl("aB3xY7z"), "https://www.upmizik.com/s/aB3xY7z");
  assert.ok(isShareSlug("aB3xY7z"));
  assert.ok(!isShareSlug("../etc/"));
  assert.equal(formatTime(75), "1:15");
});

test("the play source comes from the cookie only for the same song", () => {
  const id = "fefb961b-def3-4b4f-82ef-4561bb7df1e8";
  assert.equal(sourceFromCookie(`a=1; um_src=${id}%3Atiktok; b=2`, id), "tiktok");
  assert.equal(sourceFromCookie(`um_src=${id}:whatsapp`, id), "whatsapp");
  assert.equal(sourceFromCookie(`um_src=${id}%3Aevil`, id), "other");
  assert.equal(sourceFromCookie(`um_src=other-song%3Atiktok`, id), null);
  assert.equal(sourceFromCookie("a=1", id), null);
  assert.equal(sourceFromCookie("um_src=%E0%A4%A", id), null);
});
