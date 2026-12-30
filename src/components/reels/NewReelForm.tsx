"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/LangProvider";
import { createClient } from "@/lib/supabase/client";
import { StatusEditor } from "@/components/status/StatusEditor";

const MAX_SECONDS = 180; // the uploaded file; fans see a part of 60 s max
const MAX_BYTES = 500 * 1024 * 1024;

type Upload = { endpoint: string; libraryId: string; videoId: string; expire: number; signature: string };
type Phase = "pick" | "uploading" | "processing" | "failed";

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(0)} MB`;

// "#Konpa kanaval,  #Rap" → ["konpa", "kanaval", "rap"]
function parseTags(raw: string) {
  return [...new Set(raw.split(/[\s,]+/).map((x) => x.replace(/^#+/, "").toLowerCase()).filter((x) => /^[\p{L}\p{N}_]{1,40}$/u.test(x)))].slice(0, 10);
}

function readDuration(file: File): Promise<{ seconds: number; url: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => resolve({ seconds: v.duration, url });
    v.onerror = () => reject(new Error("unreadable"));
    v.src = url;
  });
}

export function NewReelForm({ songs }: { songs: { id: string; title: string }[] }) {
  const { t } = useT();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState("");
  const [phase, setPhase] = useState<Phase>("pick");
  const [editing, setEditing] = useState(false);
  const [trim, setTrim] = useState<{ start: number; end: number } | null>(null);
  const [coverAt, setCoverAt] = useState(0);
  const [rights, setRights] = useState(false);
  const [songId, setSongId] = useState("");
  const previewRef = useRef<HTMLVideoElement>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const aborter = useRef<{ abort: () => unknown } | null>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function pick(f: File | undefined) {
    setError(null);
    if (!f) return;
    if (!f.type.startsWith("video/")) return setError(t("Chwazi yon fichye videyo."));
    if (f.size > MAX_BYTES) return setError(t("Videyo a twò gwo ({size}). Maksimòm: 500 MB.", { size: mb(f.size) }));
    try {
      const { seconds, url } = await readDuration(f);
      if (seconds > MAX_SECONDS + 0.5) {
        URL.revokeObjectURL(url);
        return setError(t("Videyo a dire {n} segonn. Maksimòm: 3 minit (w ap chwazi 60 segonn ladan l).", { n: Math.round(seconds) }));
      }
      if (preview) URL.revokeObjectURL(preview);
      setPreview(url);
      setFile(f);
      setTrim(seconds > 60.5 ? { start: 0, end: 60 } : null);
      setCoverAt(0);
      setEditing(true); // cut it right away, like a status
    } catch {
      setError(t("Nou pa rive li videyo sa a. Eseye yon lòt fichye (MP4 oswa MOV)."));
    }
  }

  // Grab the frame shown in the preview as a JPEG (max 720 px wide).
  // A black (or almost black) frame is not kept: Bunny's own thumbnail is shown instead.
  async function captureCover(): Promise<Blob | null> {
    const v = previewRef.current;
    if (!v || !v.videoWidth) return null;
    if (v.seeking) await new Promise((r) => v.addEventListener("seeked", r, { once: true }));
    const w = Math.min(720, v.videoWidth);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = Math.round((v.videoHeight / v.videoWidth) * w);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    try {
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      let sum = 0;
      let n = 0;
      for (let i = 0; i < data.length; i += 4 * 97) {
        sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        n++;
      }
      if (n && sum / n < 18) return null;
    } catch {
      return null;
    }
    return new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  }

  // Default preview image: a bit into the clip, not the first frame (often black)
  function defaultCoverAt(duration: number) {
    const start = trim?.start ?? 0;
    const end = trim?.end ?? duration;
    return Math.min(end, start + Math.max(1, (end - start) * 0.25));
  }

  function seekCover(sec: number) {
    setCoverAt(sec);
    const v = previewRef.current;
    if (v) v.currentTime = sec;
  }

  async function waitReady(reelId: string) {
    setPhase("processing");
    for (let i = 0; i < 180; i++) {
      await new Promise((r) => setTimeout(r, i < 5 ? 3000 : 5000));
      const res = await fetch(`/api/reels/${reelId}`, { method: "POST" }).catch(() => null);
      const d = (await res?.json().catch(() => null)) as { status?: string; progress?: number; error?: string } | null;
      if (d?.status === "ready") return router.push(`/reels?r=${reelId}`);
      if (d?.status === "failed") {
        setPhase("failed");
        return setError(d.error ?? t("Videyo a pa rive prepare. Eseye voye l ankò."));
      }
      if (typeof d?.progress === "number") setProgress(d.progress);
    }
    // Still encoding after a long time: the reel will appear once Bunny is done
    router.push("/reels");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError(t("Chwazi videyo a."));
    const name = title.replace(/\s+/g, " ").trim();
    if (!name) return setError(t("Mete yon tit."));
    if (!rights) return setError(t("Konfime ou gen dwa sou videyo a ak mizik li."));
    setError(null);
    setPhase("uploading");
    setProgress(0);

    // The preview image the artist picked, saved in their folder
    let coverPath: string | null = null;
    const cover = await captureCover();
    if (cover) {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (auth.user) {
        const path = `${auth.user.id}/reels/${crypto.randomUUID()}.jpg`;
        const { error: upErr } = await supabase.storage.from("covers").upload(path, cover, { contentType: "image/jpeg" });
        if (!upErr) coverPath = path;
      }
    }

    const res = await fetch("/api/reels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: name,
        hashtags: parseTags(tags),
        rights: true,
        coverPath,
        trimStart: trim?.start ?? null,
        trimEnd: trim?.end ?? null,
        songId: songId || null,
      }),
    }).catch(() => null);
    const d = (await res?.json().catch(() => null)) as { reelId?: string; upload?: Upload; error?: string } | null;
    if (!res?.ok || !d?.reelId || !d.upload) {
      setPhase("pick");
      return setError(d?.error ?? t("Nou pa rive kòmanse voye videyo a. Tcheke koneksyon w."));
    }

    const { Upload } = await import("tus-js-client");
    const up = d.upload;
    const reelId = d.reelId;
    const upload = new Upload(file, {
      endpoint: up.endpoint,
      retryDelays: [0, 3000, 5000, 10000, 20000, 60000],
      chunkSize: 8 * 1024 * 1024,
      headers: {
        AuthorizationSignature: up.signature,
        AuthorizationExpire: String(up.expire),
        VideoId: up.videoId,
        LibraryId: up.libraryId,
      },
      metadata: { filetype: file.type, title: name },
      onProgress: (sent, total) => setProgress(Math.round((sent / total) * 100)),
      onError: () => {
        setPhase("pick");
        setError(t("Voye a koupe. Tcheke koneksyon w epi eseye ankò."));
      },
      onSuccess: () => {
        waitReady(reelId);
      },
    });
    aborter.current = upload;
    upload.start();
  }

  if (phase === "uploading" || phase === "processing") {
    return (
      <div className="space-y-4" aria-live="polite">
        <p className="text-sm text-zinc-300">
          {phase === "uploading" ? t("N ap voye videyo a... {n}%", { n: progress }) : t("N ap prepare videyo a pou tout telefòn... {n}%", { n: progress })}
        </p>
        <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
          <div className="h-full bg-citron-400 transition-[width]" style={{ width: `${progress}%` }} />
        </div>
        <p className="text-xs text-zinc-500">
          {phase === "uploading" ? t("Kite paj sa a louvri jiskaske voye a fini.") : t("Ou ka kite paj la: reel la ap parèt pou kont li lè l pare.")}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {editing && file && (
        <StatusEditor
          file={file}
          kind="video"
          onlyTrim
          onCancel={() => setEditing(false)}
          onDone={(r) => {
            setEditing(false);
            const next = r.trimStart != null && r.trimEnd != null ? { start: r.trimStart, end: r.trimEnd } : null;
            setTrim(next);
            seekCover(next?.start ?? 0);
          }}
        />
      )}

      {preview ? (
        <div className="space-y-3">
          <video
            ref={previewRef}
            src={preview}
            className="mx-auto max-h-80 w-auto rounded-xl bg-black"
            muted
            playsInline
            preload="auto"
            onLoadedData={(e) => seekCover(defaultCoverAt(e.currentTarget.duration || 0))}
          />
          <div>
            <label htmlFor="reel-cover" className="mb-1.5 block text-sm font-medium text-zinc-300">
              {t("Imaj aperçu")}
            </label>
            <input
              id="reel-cover"
              type="range"
              min={trim?.start ?? 0}
              max={trim?.end ?? previewRef.current?.duration ?? 60}
              step={0.1}
              value={coverAt}
              onChange={(e) => seekCover(Number(e.target.value))}
              className="w-full accent-citron-400"
            />
            <p className="mt-1 text-xs text-zinc-500">{t("Glise pou chwazi imaj moun ap wè anvan videyo a jwe.")}</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-zinc-400">
              {trim ? t("Moso: {a} s rive {b} s", { a: trim.start.toFixed(1), b: trim.end.toFixed(1) }) : t("Tout videyo a")}
            </span>
            <span className="flex gap-3">
              <button type="button" onClick={() => setEditing(true)} className="font-medium text-white underline-offset-2 hover:underline">
                {t("Koupe videyo a")}
              </button>
              <label className="cursor-pointer font-medium text-zinc-400 hover:text-white">
                {t("Chanje videyo")}
                <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
              </label>
            </span>
          </div>
        </div>
      ) : (
        <label className="block cursor-pointer overflow-hidden rounded-xl border border-dashed border-zinc-700 bg-zinc-900 hover:border-zinc-500">
          <span className="flex flex-col items-center justify-center gap-1 px-4 py-12 text-center">
            <span className="font-medium text-white">{t("Chwazi videyo a")}</span>
            <span className="text-xs text-zinc-500">{t("MP4 oswa MOV, jiska 3 minit ak 500 MB. W ap koupe 60 segonn.")}</span>
          </span>
          <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
      )}

      <div>
        <label htmlFor="reel-title" className="mb-1.5 block text-sm font-medium text-zinc-300">
          {t("Tit")}
        </label>
        <input
          id="reel-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={150}
          required
          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-white focus:border-citron-400 focus:outline-none"
        />
      </div>

      <div>
        <label htmlFor="reel-tags" className="mb-1.5 block text-sm font-medium text-zinc-300">
          {t("Hashtags")}
        </label>
        <input
          id="reel-tags"
          value={tags}
          onChange={(e) => setTags(e.target.value)}
          placeholder="#konpa #kanaval"
          className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-white placeholder:text-zinc-600 focus:border-citron-400 focus:outline-none"
        />
        <p className="mt-1 text-xs text-zinc-500">{t("Jiska 10, separe ak yon espas.")}</p>
      </div>

      {songs.length > 0 && (
        <div>
          <label htmlFor="reel-song" className="mb-1.5 block text-sm font-medium text-zinc-300">
            {t("Mizik pou moun yo koute")}
          </label>
          <select
            id="reel-song"
            value={songId}
            onChange={(e) => setSongId(e.target.value)}
            className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-3 text-white focus:border-citron-400 focus:outline-none"
          >
            <option value="">{t("Otomatik: mizik an avan an oswa sa ki pi koute a")}</option>
            {songs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
          <p className="mt-1 text-xs text-zinc-500">{t("Bouton “Koute sou UpMizik” la ap mennen moun sou mizik sa a.")}</p>
        </div>
      )}

      <label className="flex cursor-pointer items-start gap-3 text-sm text-zinc-300">
        <input type="checkbox" checked={rights} onChange={(e) => setRights(e.target.checked)} required className="mt-0.5 h-4 w-4 accent-citron-400" />
        <span>{t("Mwen gen dwa sou videyo sa a ak mizik li.")}</span>
      </label>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <button type="submit" disabled={!file || !rights} className="btn-primary w-full rounded-xl px-4 py-3 font-semibold disabled:opacity-50">
        {t("Pibliye reel la")}
      </button>
    </form>
  );
}
