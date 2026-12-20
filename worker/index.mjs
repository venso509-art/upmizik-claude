// UpMizik share-video worker.
// Loop: claim a queued job → fetch the card images from the site → ffmpeg → upload to the "share" bucket → finish.
// Runs as its own Coolify service. Environment variables (set in Coolify, never in the repo):
//   SUPABASE_URL, SUPABASE_ANON_KEY            the public project URL and publishable/anon key
//   SHARE_WORKER_EMAIL, SHARE_WORKER_PASSWORD  the worker's own Auth account (listed in share_workers)
//   SHARE_SITE_URL (default https://www.upmizik.com), FFMPEG_PATH (default ffmpeg), HEALTH_PORT (default 8080)

import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, rm, stat, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createClient } from "./supabase.mjs";
import { clipPlan, ffmpegArgs, parseBar, storagePath } from "./render.mjs";

const env = (name, fallback) => {
  // Trim spaces and surrounding quotes that are easy to paste by mistake in Coolify
  const v = (process.env[name] ?? fallback)?.trim().replace(/^(["'])(.*)\1$/, "$2");
  if (v === undefined || v === "") throw new Error(`Missing environment variable ${name}`);
  return v;
};

const SUPABASE_URL = env("SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
const SITE = env("SHARE_SITE_URL", "https://www.upmizik.com").replace(/\/+$/, "");
const FFMPEG = env("FFMPEG_PATH", "ffmpeg");
const POLL_MS = 5_000;
const ERROR_WAIT_MS = 15_000;
const CLEANUP_EVERY_MS = 60 * 60 * 1000;
const FFMPEG_TIMEOUT_MS = 120_000;
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
const MAX_AUDIO_BYTES = 200 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

const db = createClient({
  url: SUPABASE_URL,
  anonKey: env("SUPABASE_ANON_KEY", process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY),
  email: env("SHARE_WORKER_EMAIL"),
  password: env("SHARE_WORKER_PASSWORD"),
});

const log = (...args) => console.log(new Date().toISOString(), ...args);
let stopping = false;
let lastLoopOk = Date.now();

// ---------- downloads ----------

async function download(url, file, maxBytes, timeoutMs, expectType) {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok || !res.body) throw new Error(`download ${new URL(url).pathname}: HTTP ${res.status}`);
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  if (expectType && !expectType(type)) throw new Error(`download ${new URL(url).pathname}: unexpected type ${type}`);
  let bytes = 0;
  const limit = new Transform({
    transform(chunk, _enc, cb) {
      bytes += chunk.length;
      cb(bytes > maxBytes ? new Error("download too large") : null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(res.body), limit, createWriteStream(file));
  return res.headers;
}

function cardUrl(job, plan, kind) {
  const q = new URLSearchParams({ kind, bg: "1", len: String(plan.length), start: String(plan.start) });
  return `${SITE}/api/share/card/${job.song_id}?${q}`;
}

// ---------- ffmpeg ----------

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (d) => { stderr = (stderr + d).slice(-2000); });
    const timer = setTimeout(() => child.kill("SIGKILL"), FFMPEG_TIMEOUT_MS);
    child.on("error", (e) => { clearTimeout(timer); reject(e); });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg ${signal ? `killed (${signal})` : `exit ${code}`}: ${stderr.trim().slice(-400)}`));
    });
  });
}

// ---------- one job ----------

async function processJob(job) {
  const plan = clipPlan(job);
  const path = storagePath(job);
  const dir = await mkdtemp(join(tmpdir(), "share-"));
  const t0 = Date.now();
  try {
    const isPng = (t) => t === "image/png";
    const files = { base: join(dir, "base.png"), end: join(dir, "end.png"), audio: join(dir, "audio"), out: join(dir, "clip.mp4") };

    const [baseHeaders] = await Promise.all([
      download(cardUrl(job, plan, "layer"), files.base, MAX_IMAGE_BYTES, 60_000, isPng),
      download(cardUrl(job, plan, "end"), files.end, MAX_IMAGE_BYTES, 60_000, isPng),
      download(db.publicUrl("audio", job.audio_path), files.audio, MAX_AUDIO_BYTES, 120_000, null),
    ]);
    const bar = parseBar(baseHeaders.get("x-share-bar"));
    if (!bar) throw new Error("card route did not send a valid X-Share-Bar header");

    await runFfmpeg(ffmpegArgs({ ...files, bar, plan }));

    const { size } = await stat(files.out);
    if (size < 1000 || size > MAX_VIDEO_BYTES) throw new Error(`bad output size ${size}`);
    const uploaded = await db.upload("share", path, await readFile(files.out), "video/mp4");
    const kept = await db.rpc("finish_share_job", { p_id: job.id, p_path: path, p_bytes: size });
    if (kept !== true) {
      // The job became stale while rendering: the file is an orphan, remove it
      await db.remove("share", [path]).catch(() => {});
      log(`job ${job.id} was no longer rendering; file removed`);
      return;
    }
    log(`job ${job.id} ready (${job.kind}, ${(size / 1e6).toFixed(1)} MB, ${uploaded}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// ---------- cleanup of old videos ----------

async function cleanup() {
  const rows = (await db.rpc("share_cleanup_list", { p_limit: 100 })) ?? [];
  let removed = 0;
  for (const row of rows) {
    // Forget the row first: if that works, nobody points at the file any more
    const forgotten = await db.rpc("forget_share_asset", { p_id: row.id });
    if (forgotten === true && row.path) removed += await db.remove("share", [row.path]).catch(() => 0);
  }
  if (rows.length) log(`cleanup: ${rows.length} rows, ${removed} files removed`);
}

// ---------- main loop ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const email = env("SHARE_WORKER_EMAIL");
  // Shows which account and project are used without revealing them fully
  log(`share worker started (site ${SITE}, account ${email.slice(0, 3)}…@${email.split("@")[1] ?? "?"}, project ${new URL(SUPABASE_URL).hostname.split(".")[0].slice(0, 6)}…)`);
  await db.token(); // fail fast on a wrong email/password
  let nextCleanup = Date.now() + 60_000;

  while (!stopping) {
    try {
      if (Date.now() >= nextCleanup) {
        nextCleanup = Date.now() + CLEANUP_EVERY_MS;
        await cleanup().catch((e) => log("cleanup error:", e.message));
      }
      const job = await db.rpc("claim_share_job");
      lastLoopOk = Date.now();
      if (!job) {
        await sleep(POLL_MS);
        continue;
      }
      try {
        await processJob(job);
      } catch (e) {
        log(`job ${job.id} failed (attempt ${job.attempts}):`, e.message);
        await db.rpc("fail_share_job", { p_id: job.id, p_error: String(e.message).slice(0, 500) })
          .catch((err) => log("fail_share_job error:", err.message));
      }
    } catch (e) {
      log("loop error:", e.message);
      await sleep(ERROR_WAIT_MS);
    }
  }
  log("share worker stopped");
  process.exit(0);
}

// Health check for Coolify: 200 while the loop talks to the database, 503 after 5 minutes of errors
createServer((req, res) => {
  const ok = Date.now() - lastLoopOk < 5 * 60_000;
  res.writeHead(ok ? 200 : 503, { "Content-Type": "text/plain" });
  res.end(ok ? "ok" : "stuck");
}).listen(Number(process.env.HEALTH_PORT || 8080));

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    if (stopping) process.exit(1);
    stopping = true; // finish the current job, then exit
    log(`${sig} received, finishing current job`);
  });
}

main().catch((e) => {
  log("fatal:", e.message);
  process.exit(1);
});
