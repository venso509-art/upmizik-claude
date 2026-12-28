"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/components/LangProvider";

const MAX_SECONDS = 60;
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

export function NewReelForm() {
  const { t } = useT();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [tags, setTags] = useState("");
  const [phase, setPhase] = useState<Phase>("pick");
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
        return setError(t("Videyo a dire {n} segonn. Maksimòm: 60 segonn.", { n: Math.round(seconds) }));
      }
      if (preview) URL.revokeObjectURL(preview);
      setPreview(url);
      setFile(f);
    } catch {
      setError(t("Nou pa rive li videyo sa a. Eseye yon lòt fichye (MP4 oswa MOV)."));
    }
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
    setError(null);
    setPhase("uploading");
    setProgress(0);

    const res = await fetch("/api/reels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: name, hashtags: parseTags(tags) }),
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
      <label className="block cursor-pointer overflow-hidden rounded-xl border border-dashed border-zinc-700 bg-zinc-900 hover:border-zinc-500">
        {preview ? (
          <video src={preview} className="mx-auto max-h-80 w-auto" muted playsInline controls />
        ) : (
          <span className="flex flex-col items-center justify-center gap-1 px-4 py-12 text-center">
            <span className="font-medium text-white">{t("Chwazi videyo a")}</span>
            <span className="text-xs text-zinc-500">{t("MP4 oswa MOV, jiska 60 segonn ak 500 MB")}</span>
          </span>
        )}
        <input type="file" accept="video/mp4,video/quicktime,video/webm,video/*" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
      </label>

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

      {error && <p className="text-sm text-red-400">{error}</p>}

      <button type="submit" disabled={!file} className="btn-primary w-full rounded-xl px-4 py-3 font-semibold disabled:opacity-50">
        {t("Pibliye reel la")}
      </button>
    </form>
  );
}
