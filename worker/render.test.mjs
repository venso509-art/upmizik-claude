import { test } from "node:test";
import assert from "node:assert/strict";
import { clipPlan, ffmpegArgs, parseBar, storagePath } from "./render.mjs";

const SONG = "fefb961b-def3-4b4f-82ef-4561bb7df1e8";
const KEY = "0123456789abcdef0123456789abcdef";

test("clipPlan: normal 15 s clip", () => {
  const p = clipPlan({ length_seconds: 15, start_seconds: 30, duration_seconds: 200 });
  assert.deepEqual(p, { length: 15, start: 30, audio: 15, fadeOutStart: 13.5, endCardAt: 12 });
});

test("clipPlan: 30 s clip", () => {
  const p = clipPlan({ length_seconds: 30, start_seconds: 0, duration_seconds: 200 });
  assert.equal(p.length, 30);
  assert.equal(p.endCardAt, 27);
});

test("clipPlan: track shorter than the clip fades out early", () => {
  const p = clipPlan({ length_seconds: 15, start_seconds: 0, duration_seconds: 8 });
  assert.equal(p.audio, 8);
  assert.equal(p.fadeOutStart, 6.5);
  assert.equal(p.length, 15);
});

test("clipPlan: odd values are clamped", () => {
  const p = clipPlan({ length_seconds: 99, start_seconds: -4, duration_seconds: null });
  assert.equal(p.length, 15);
  assert.equal(p.start, 0);
  assert.equal(p.audio, 15);
  const q = clipPlan({ length_seconds: 15, start_seconds: 100, duration_seconds: 100 });
  assert.equal(q.audio, 1);
  assert.equal(q.fadeOutStart, 0);
});

test("parseBar", () => {
  assert.deepEqual(parseBar("80,1436,760,10"), { x: 80, y: 1436, w: 760, h: 10 });
  assert.equal(parseBar(null), null);
  assert.equal(parseBar("1,2,3"), null);
  assert.equal(parseBar("80,1436,760.5,10"), null);
  assert.equal(parseBar("1000,10,200,10"), null);
  assert.equal(parseBar("-1,10,200,10"), null);
});

test("storagePath matches the DB rule and rejects bad input", () => {
  assert.equal(storagePath({ song_id: SONG, cache_key: KEY }), `${SONG}/${KEY}.mp4`);
  assert.throws(() => storagePath({ song_id: SONG, cache_key: "../x" }));
  assert.throws(() => storagePath({ song_id: "../../etc", cache_key: KEY }));
});

test("ffmpegArgs: fixed codecs, timing and safe inputs", () => {
  const plan = clipPlan({ length_seconds: 15, start_seconds: 30, duration_seconds: 200 });
  const args = ffmpegArgs({ base: "/t/base.png", end: "/t/end.png", audio: "/t/audio", out: "/t/clip.mp4", bar: { x: 80, y: 1436, w: 760, h: 10 }, plan });
  const s = args.join(" ");
  assert.match(s, /-ss 30 -t 15 -i \/t\/audio/);
  assert.match(s, /-c:v libx264 -preset veryfast -crf 23 -pix_fmt yuv420p -r 30/);
  assert.match(s, /-c:a aac -b:a 128k/);
  assert.match(s, /\+faststart/);
  const filter = args[args.indexOf("-filter_complex") + 1];
  assert.match(filter, /crop=760:10:80:1436/);
  assert.match(filter, /xfade=transition=fade:duration=0\.6:offset=12/);
  assert.match(filter, /min\(t\/12\\,1\)/);
  assert.match(filter, /afade=t=out:st=13\.5:d=1\.5/);
  assert.equal(args.at(-1), "/t/clip.mp4");
  // every input is local-only; the audio may only be a plain audio container
  assert.equal(args.filter((v) => v === "-protocol_whitelist").length, 3);
  assert.match(s, /-protocol_whitelist file -format_whitelist [a-z0-9,]+ -ss 30 -t 15 -i \/t\/audio/);
  assert.ok(!/hls|concat/.test(args[args.indexOf("-format_whitelist") + 1]));
});
