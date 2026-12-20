// Pure helpers for the share-video worker: clip timing and the ffmpeg command line.
// No I/O here, so everything is unit tested (render.test.mjs).

export const FPS = 30;
export const END_CARD_SECONDS = 3;
export const FADE_IN = 0.5;
export const FADE_OUT = 1.5;
export const CROSSFADE = 0.6;
export const WIDTH = 1080;
export const HEIGHT = 1920;

// The audio is an artist upload, so ffmpeg may only read a local file in a plain audio container:
// no playlists (hls, concat), no network protocols. These match the formats the site accepts.
export const AUDIO_FORMATS = "mp3,mov,mp4,m4a,3gp,3g2,mj2,wav,flac,ogg,aac,webm,matroska";
const PATH_RE = /^[0-9a-f-]{36}\/[0-9a-f]{32}\.mp4$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// Timing of one clip. The end card is inside the clip length (15 s = 12 s music view + 3 s end card).
// If the track ends before the clip does, the audio fades out early and the rest is silence.
export function clipPlan(job) {
  const length = job.length_seconds === 30 ? 30 : 15;
  const start = Math.max(0, Math.floor(Number(job.start_seconds) || 0));
  const duration = Number(job.duration_seconds);
  const left = Number.isFinite(duration) && duration > 0 ? duration - start : length;
  const audio = Math.max(1, Math.min(length, left));
  return {
    length,
    start,
    audio,
    fadeOutStart: Math.max(0, round3(audio - FADE_OUT)),
    endCardAt: length - END_CARD_SECONDS,
  };
}

// "x,y,w,h" from the X-Share-Bar header; null when missing or outside the frame
export function parseBar(header) {
  if (typeof header !== "string") return null;
  const parts = header.split(",").map((v) => Number(v.trim()));
  if (parts.length !== 4 || parts.some((v) => !Number.isInteger(v) || v < 0)) return null;
  const [x, y, w, h] = parts;
  if (w < 2 || h < 2 || x + w > WIDTH || y + h > HEIGHT) return null;
  return { x, y, w, h };
}

export function storagePath(job) {
  const path = `${job.song_id}/${job.cache_key}.mp4`;
  if (!UUID_RE.test(String(job.song_id)) || !PATH_RE.test(path)) throw new Error("bad job id or cache key");
  return path;
}

// ffmpeg arguments (passed to spawn without a shell). Inputs:
//   0: base frame (blurred cover + cover + texts + empty bar), looped
//   1: end card frame, looped for the last seconds
//   2: the song's audio file
// The citron fill grows across the bar over the clip; the end card cross-fades in at the end.
export function ffmpegArgs({ base, end, audio, out, bar, plan }) {
  const L = plan.length;
  const endLen = END_CARD_SECONDS;
  const xfadeAt = round3(L - endLen);
  const filter = [
    `[0:v]fps=${FPS},format=yuv420p,split[b0][b1]`,
    `[b1]crop=${bar.w}:${bar.h}:${bar.x}:${bar.y}[track]`,
    `color=c=0xFFD700:s=${bar.w}x${bar.h}:r=${FPS}:d=${L},format=yuv420p[fill]`,
    `[track][fill]overlay=x='-w+w*min(t/${L - endLen}\\,1)':y=0:eval=frame:shortest=1[bar]`,
    `[b0][bar]overlay=${bar.x}:${bar.y}:shortest=1[main]`,
    `[1:v]fps=${FPS},format=yuv420p[endv]`,
    `[main][endv]xfade=transition=fade:duration=${CROSSFADE}:offset=${xfadeAt}[v]`,
    `[2:a]aformat=sample_rates=44100:channel_layouts=stereo,` +
      `afade=t=in:st=0:d=${FADE_IN},afade=t=out:st=${plan.fadeOutStart}:d=${FADE_OUT},` +
      `apad=whole_dur=${L},atrim=0:${L}[a]`,
  ].join(";");

  return [
    "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
    "-protocol_whitelist", "file", "-f", "image2", "-loop", "1", "-framerate", String(FPS), "-t", String(L), "-i", base,
    "-protocol_whitelist", "file", "-f", "image2", "-loop", "1", "-framerate", String(FPS), "-t", String(endLen), "-i", end,
    "-protocol_whitelist", "file", "-format_whitelist", AUDIO_FORMATS,
    "-ss", String(plan.start), "-t", String(plan.audio), "-i", audio,
    "-filter_complex", filter,
    "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-profile:v", "high", "-level", "4.1",
    "-c:a", "aac", "-b:a", "128k", "-ar", "44100",
    "-t", String(L),
    "-movflags", "+faststart",
    "-threads", "2",
    out,
  ];
}

function round3(n) {
  return Math.round(n * 1000) / 1000;
}
