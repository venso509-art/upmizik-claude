"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/components/LangProvider";
import { CLIP_LENGTHS, END_CARD_SECONDS, formatTime, shareCaption, shortLinkUrl, type ClipLength, type ShareSource } from "@/lib/shareCard/text";

// Share sheet for one song, in the artist dashboard:
// pick the moment (timeline + listen), get the vertical video, the tracked link and the caption.

export type ShareSong = {
  id: string;
  title: string;
  artistName: string;
  coverUrl: string | null;
  audioUrl: string;
  durationSeconds: number | null;
};

type Settings = {
  slug: string;
  enabled: boolean;
  highlight: number | null;
  duration: number | null;
  public: boolean;
  start15: number;
  start30: number;
};

type VideoState =
  | { step: "idle" }
  | { step: "working"; since: number }
  | { step: "ready"; url: string }
  | { step: "error"; message: string };

const PLATFORMS: { id: ShareSource; label: string }[] = [
  { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "facebook", label: "Facebook" },
];

const POLL_MS = 2000;
const POLL_MAX = 60; // about 2 minutes
const AUTOSAVE_MS = 700;
const CITRON = "#FFD700";

function fileName(title: string, len: number) {
  const base = title.normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `upmizik-${base || "chante"}-${len}s.mp4`;
}

// ---------- small icons (stroke = currentColor) ----------
function Icon({ d, className = "h-4 w-4", filled = false }: { d: string; className?: string; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`${className} shrink-0 stroke-current ${filled ? "fill-current" : "fill-none"}`} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
const I = {
  close: "M6 6l12 12M18 6L6 18",
  play: "M8 5.5v13l10.5-6.5z",
  pause: "M8 5v14M16 5v14",
  copy: "M9 9h10v10H9zM5 15V5h10",
  check: "M5 12.5l4.5 4.5L19 7",
  share: "M12 3v12M7.5 7.5L12 3l4.5 4.5M5 13v6h14v-6",
  download: "M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19h14",
};

export function SharePanel({ song, onClose }: { song: ShareSong; onClose: () => void }) {
  const { t } = useT();
  const supabase = useRef(createClient()).current;
  const audioRef = useRef<HTMLAudioElement>(null);
  const stopAt = useRef<number | null>(null);

  const [settings, setSettings] = useState<Settings | null>(null);
  const [loadError, setLoadError] = useState<string>();
  const [length, setLength] = useState<ClipLength>(15);
  const [platform, setPlatform] = useState<ShareSource>("tiktok");
  const [start, setStart] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState<number | null>(null);
  const [video, setVideo] = useState<VideoState>({ step: "idle" });
  const [elapsed, setElapsed] = useState(0);
  const [caption, setCaption] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const [busyFile, setBusyFile] = useState(false);
  const [shareHint, setShareHint] = useState<string>();
  const [canShareFiles, setCanShareFiles] = useState(false);
  // The video file, downloaded as soon as it is ready: iPhones only open the share sheet
  // if it is called right after the tap, without waiting for a download.
  const fileRef = useRef<{ url: string; file: File } | null>(null);

  const duration = settings?.duration ?? song.durationSeconds ?? null;
  const timeline = Math.max(duration ?? 0, length); // seconds shown on the timeline
  const maxStart = duration ? Math.max(0, duration - length) : 0;
  const savedStart = settings ? (length === 30 ? settings.start30 : settings.start15) : 0;
  const pendingSave = settings !== null && start !== savedStart;
  const link = settings ? shortLinkUrl(settings.slug, platform) : "";

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("share_settings", { p_song_id: song.id });
    if (error || !data) return setLoadError(t("Nou pa ka chaje paramèt pataj yo. Eseye ankò."));
    setSettings(data as Settings);
  }, [supabase, song.id, t]);

  useEffect(() => {
    load();
  }, [load]);

  // Can this device share a video file (phones mostly)?
  useEffect(() => {
    try {
      const probe = new File([new Uint8Array(1)], "probe.mp4", { type: "video/mp4" });
      setCanShareFiles(typeof navigator.share === "function" && !!navigator.canShare?.({ files: [probe] }));
    } catch {
      setCanShareFiles(false);
    }
  }, []);

  // The timeline follows the saved moment for the chosen length
  useEffect(() => {
    if (settings) setStart(length === 30 ? settings.start30 : settings.start15);
  }, [settings, length]);

  // The caption follows the platform link; the artist can still edit it
  useEffect(() => {
    if (settings) setCaption(shareCaption(song.title, song.artistName, link));
  }, [settings, link, song.title, song.artistName]);

  // Another length or moment means another video
  useEffect(() => {
    setVideo({ step: "idle" });
    setShareHint(undefined);
  }, [length, savedStart]);

  // Download the video in the background as soon as it is ready
  useEffect(() => {
    if (video.step !== "ready" || fileRef.current?.url === video.url) return;
    let cancelled = false;
    videoFile(video.url)
      .then((file) => {
        if (!cancelled) fileRef.current = { url: video.url, file };
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video]);

  // Elapsed seconds while the video is being made
  useEffect(() => {
    if (video.step !== "working") return;
    const id = setInterval(() => setElapsed(Math.round((Date.now() - video.since) / 1000)), 1000);
    return () => clearInterval(id);
  }, [video]);

  const save = useCallback(
    async (enabled: boolean, highlight: number | null) => {
      setSaving(true);
      setSaveError(undefined);
      const { data, error } = await supabase.rpc("set_share_settings", {
        p_song_id: song.id,
        p_enabled: enabled,
        p_highlight: highlight,
      });
      setSaving(false);
      if (error || !data) return setSaveError(t("Nou pa ka anrejistre chanjman an. Eseye ankò."));
      setSettings(data as Settings);
    },
    [supabase, song.id, t],
  );

  // The moment saves itself shortly after the artist stops moving it
  useEffect(() => {
    if (!settings || !pendingSave) return;
    const id = setTimeout(() => save(settings.enabled, start), AUTOSAVE_MS);
    return () => clearTimeout(id);
  }, [start, pendingSave, settings, save]);

  // Stop the preview at the end of the music part of the clip
  function onTimeUpdate() {
    const a = audioRef.current;
    if (!a) return;
    setPlayhead(a.currentTime);
    if (stopAt.current !== null && a.currentTime >= stopAt.current) {
      a.pause();
      stopAt.current = null;
    }
  }

  async function togglePreview() {
    const a = audioRef.current;
    if (!a) return;
    if (playing) return a.pause();
    a.currentTime = start;
    stopAt.current = start + length - END_CARD_SECONDS;
    try {
      await a.play();
    } catch {
      setSaveError(t("Nou pa ka jwe odyo a kounye a."));
    }
  }

  function moveStart(value: number) {
    setStart(value);
    const a = audioRef.current;
    if (a && playing) {
      a.currentTime = value;
      stopAt.current = value + length - END_CARD_SECONDS;
    }
  }

  // Drag on the timeline: the clip window is centered on the pointer
  function dragTo(clientX: number, el: HTMLElement) {
    const box = el.getBoundingClientRect();
    const at = ((clientX - box.left) / box.width) * timeline - length / 2;
    moveStart(Math.round(Math.min(maxStart, Math.max(0, at))));
  }

  // Ask the worker for the video, then wait until it is ready
  async function makeVideo() {
    setElapsed(0);
    setVideo({ step: "working", since: Date.now() });
    const kind = length === 30 ? "clip30" : "clip15";
    const { data, error } = await supabase.rpc("request_share_asset", { p_song_id: song.id, p_kind: kind });
    if (error || !data) return setVideo({ step: "error", message: t("Nou pa ka prepare videyo a. Eseye ankò.") });
    let r = data as { status: string; id?: string; path?: string | null };

    for (let i = 0; i < POLL_MAX && (r.status === "queued" || r.status === "rendering") && r.id; i++) {
      await new Promise((ok) => setTimeout(ok, POLL_MS));
      const res = await supabase.rpc("share_asset_status", { p_id: r.id });
      if (res.data) r = res.data as typeof r;
    }

    if (r.status === "ready" && r.path) {
      return setVideo({ step: "ready", url: supabase.storage.from("share").getPublicUrl(r.path).data.publicUrl });
    }
    const messages: Record<string, string> = {
      rate_limited: t("Ou mande twòp videyo nan dènye èdtan an. Tann yon ti moman."),
      busy: t("Gen twòp videyo k ap prepare kounye a. Eseye ankò nan kèk minit."),
      disabled: t("Pataj videyo fèmen pou chante sa a."),
      forbidden: t("Se sèlman atis chante a ki ka fè videyo l."),
      failed: t("Videyo a pa t ka fèt. Eseye ankò pita."),
    };
    setVideo({ step: "error", message: messages[r.status] ?? t("Videyo a pran twòp tan. Eseye ankò nan kèk minit.") });
  }

  async function videoFile(url: string) {
    const res = await fetch(url);
    if (!res.ok) throw new Error("download");
    return new File([await res.blob()], fileName(song.title, length), { type: "video/mp4" });
  }

  function saveFile(file: File) {
    const href = URL.createObjectURL(file);
    const a = document.createElement("a");
    a.href = href;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
  }

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((k) => (k === key ? null : k)), 2000);
    } catch {
      setCopied(null);
    }
  }

  // Phones: native share sheet with the video only (TikTok and Instagram drop the file when text
  // comes with it); the caption goes to the clipboard to paste. Elsewhere: download + caption copied.
  async function shareOrDownload(url: string, mode: "share" | "download") {
    const ready = fileRef.current?.url === url ? fileRef.current.file : null;
    if (mode === "share" && canShareFiles && ready) {
      // No await before share(): the tap must still count as the user's action
      navigator.clipboard?.writeText(caption).then(() => setCopied("caption")).catch(() => {});
      try {
        await navigator.share({ files: [ready] });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setShareHint(t("Telefòn nan pa t louvri pataj la. Telechaje videyo a, answit pibliye l nan TikTok."));
      }
      return;
    }
    setBusyFile(true);
    try {
      const file = ready ?? (await videoFile(url));
      fileRef.current = { url, file };
      if (mode === "share" && canShareFiles) {
        // The download took a moment: ask for one more tap so the phone accepts the share
        setShareHint(t("Videyo a pare. Peze \"Pataje videyo a\" ankò."));
      } else {
        saveFile(file);
        await copy(caption, "caption");
      }
    } catch {
      setVideo({ step: "error", message: t("Nou pa ka telechaje videyo a. Eseye ankò.") });
    } finally {
      setBusyFile(false);
    }
  }

  const stillUrl = settings ? `/api/share/card/${song.id}?kind=still&len=${length}&start=${savedStart}&s=${settings.slug}` : null;
  const pct = (s: number) => `${Math.min(100, Math.max(0, (s / timeline) * 100))}%`;

  return (
    <div className="text-zinc-100">
      {/* Header */}
      <div className="flex items-center gap-3">
        <span className="h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-zinc-800">
          {song.coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={song.coverUrl} alt="" className="h-full w-full object-cover" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold text-white">{t("Pataje chante a")}</h3>
          <p className="truncate text-sm text-zinc-400">
            {song.title} <span className="text-zinc-600">–</span> {song.artistName}
          </p>
        </div>
        <button
          onClick={onClose}
          className="rounded-full p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FFD700]"
          aria-label={t("Fèmen")}
        >
          <Icon d={I.close} className="h-5 w-5" />
        </button>
      </div>

      {loadError && (
        <div className="mt-6 rounded-xl bg-red-950/40 p-4 text-sm text-red-200">
          <p>{loadError}</p>
          <button onClick={load} className="mt-2 font-semibold text-white underline underline-offset-4">{t("Eseye ankò")}</button>
        </div>
      )}
      {!settings && !loadError && (
        <div className="mt-6 grid gap-6 md:grid-cols-[180px_1fr]" aria-hidden="true">
          <div className="aspect-[9/16] animate-pulse rounded-xl bg-zinc-800/70" />
          <div className="space-y-4">
            <div className="h-5 w-1/3 animate-pulse rounded bg-zinc-800/70" />
            <div className="h-12 animate-pulse rounded-lg bg-zinc-800/70" />
            <div className="h-10 animate-pulse rounded-lg bg-zinc-800/70" />
          </div>
        </div>
      )}

      {settings && !settings.enabled && (
        <div className="mt-6 rounded-xl border border-zinc-800 p-5">
          <p className="font-semibold text-white">{t("Pataj videyo fèmen pou chante sa a.")}</p>
          <p className="mt-1 text-sm text-zinc-400">{t("Lè l fèmen, pèsonn pa ka fè videyo ak chante sa a.")}</p>
          <button
            onClick={() => save(true, settings.highlight)}
            disabled={saving}
            className="mt-4 rounded-lg bg-[#FFD700] px-4 py-2 text-sm font-semibold text-black transition hover:bg-[#ffe34d] disabled:opacity-60"
          >
            {t("Limen pataj la")}
          </button>
        </div>
      )}

      {settings && settings.enabled && (
        <>
          {!settings.public && (
            <p className="mt-5 rounded-lg bg-zinc-800/60 px-3 py-2 text-sm text-zinc-300">
              {t("Chante sa a pa piblik kounye a: moun p ap ka ouvri lyen an.")}
            </p>
          )}

          <div className="mt-6 grid gap-6 md:grid-cols-[180px_1fr]">
            {/* Preview: the real video when ready, otherwise the still */}
            <div className="mx-auto w-44 md:mx-0 md:w-auto">
              <div className="relative aspect-[9/16] overflow-hidden rounded-xl bg-zinc-800 shadow-lg shadow-black/40">
                {video.step === "ready" ? (
                  <video key={video.url} src={video.url} controls playsInline className="h-full w-full object-cover" />
                ) : (
                  stillUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={stillUrl} alt={t("Apèsi videyo a")} className={`h-full w-full object-cover transition ${video.step === "working" ? "opacity-50" : ""}`} />
                  )
                )}
                {video.step === "working" && (
                  <div className="absolute inset-x-3 bottom-3 h-1 overflow-hidden rounded-full bg-white/20">
                    <div
                      className="h-full rounded-full bg-[#FFD700] transition-[width] duration-1000 ease-linear"
                      style={{ width: `${Math.min(92, (elapsed / (length === 30 ? 45 : 25)) * 100)}%` }}
                    />
                  </div>
                )}
              </div>
              {stillUrl && (
                <a
                  href={`${stillUrl}&download=1`}
                  className="mt-2 flex items-center justify-center gap-1.5 text-xs text-zinc-400 transition hover:text-white"
                >
                  <Icon d={I.download} className="h-3.5 w-3.5" />
                  {t("Telechaje imaj la")}
                </a>
              )}
            </div>

            <div className="min-w-0 space-y-6">
              {/* Moment */}
              <section aria-labelledby="share-moment">
                <div className="flex items-center justify-between gap-3">
                  <h4 id="share-moment" className="text-sm font-semibold text-white">{t("Kote videyo a kòmanse")}</h4>
                  <div className="inline-flex rounded-lg bg-zinc-800/80 p-0.5" role="group" aria-label={t("Longè videyo a")}>
                    {CLIP_LENGTHS.map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() => setLength(l)}
                        aria-pressed={length === l}
                        className={`rounded-md px-3 py-1 text-xs font-semibold transition ${length === l ? "bg-zinc-100 text-black" : "text-zinc-400 hover:text-white"}`}
                      >
                        {l} s
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={togglePreview}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-black transition hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD700]"
                    aria-label={playing ? t("Kanpe") : t("Tande moso sa a")}
                  >
                    <Icon d={playing ? I.pause : I.play} filled={!playing} className={`h-4 w-4 ${playing ? "" : "translate-x-px"}`} />
                  </button>

                  {/* Timeline: the whole song, the clip window in citron */}
                  <div
                    className={`relative h-12 min-w-0 flex-1 touch-none select-none ${maxStart > 0 ? "cursor-grab active:cursor-grabbing" : ""}`}
                    onPointerDown={(e) => {
                      if (maxStart === 0) return;
                      e.currentTarget.setPointerCapture(e.pointerId);
                      dragTo(e.clientX, e.currentTarget);
                    }}
                    onPointerMove={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) dragTo(e.clientX, e.currentTarget);
                    }}
                  >
                    <div className="absolute inset-y-0 left-0 right-0 flex items-center gap-[2px] overflow-hidden rounded-md" aria-hidden="true">
                      {Array.from({ length: 48 }, (_, i) => {
                        const h = 30 + Math.round(55 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.37)));
                        const at = ((i + 0.5) / 48) * timeline;
                        const inside = at >= start && at <= start + length;
                        return <span key={i} className="flex-1 rounded-full" style={{ height: `${h}%`, backgroundColor: inside ? CITRON : "rgb(63 63 70)" }} />;
                      })}
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={maxStart}
                      step={1}
                      value={Math.min(start, maxStart)}
                      disabled={maxStart === 0}
                      onChange={(e) => moveStart(Number(e.target.value))}
                      aria-label={t("Kote videyo a kòmanse")}
                      aria-valuetext={`${formatTime(start)} – ${formatTime(start + length)}`}
                      className="peer sr-only"
                    />
                    <div
                      className="pointer-events-none absolute inset-y-0 rounded-md border-2 border-[#FFD700] peer-focus-visible:ring-2 peer-focus-visible:ring-white peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-zinc-900"
                      style={{ left: pct(start), width: pct(length) }}
                      aria-hidden="true"
                    />
                    {playing && playhead !== null && (
                      <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white" style={{ left: pct(playhead) }} aria-hidden="true" />
                    )}
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between pl-[52px] text-xs tabular-nums text-zinc-500">
                  <span className="font-semibold text-zinc-200">
                    {formatTime(start)} – {formatTime(start + length)}
                  </span>
                  <span>
                    {saving ? t("Ap anrejistre...") : pendingSave ? "" : settings.highlight !== null ? t("Anrejistre.") : ""}
                    {duration ? <span className="ml-3">{formatTime(duration)}</span> : null}
                  </span>
                </div>
                {settings.highlight !== null && !saving && (
                  <button type="button" onClick={() => save(true, null)} className="mt-1 pl-[52px] text-xs text-zinc-500 underline-offset-4 hover:text-white hover:underline">
                    {t("Remèt moman default la")}
                  </button>
                )}
                {saveError && <p className="mt-2 text-xs text-red-300" role="alert">{saveError}</p>}
                <audio
                  ref={audioRef}
                  src={song.audioUrl}
                  preload="none"
                  onPlay={() => setPlaying(true)}
                  onPause={() => { setPlaying(false); setPlayhead(null); }}
                  onTimeUpdate={onTimeUpdate}
                />
              </section>

              {/* Video */}
              <section aria-live="polite">
                {video.step === "idle" && (
                  <button
                    type="button"
                    onClick={makeVideo}
                    disabled={pendingSave || saving}
                    className="w-full rounded-xl bg-[#FFD700] px-4 py-3 text-sm font-bold text-black transition hover:bg-[#ffe34d] disabled:opacity-50"
                  >
                    {t("Kreye videyo {n} segonn nan", { n: length })}
                  </button>
                )}
                {video.step === "working" && (
                  <div className="rounded-xl bg-zinc-800/60 px-4 py-3 text-sm text-zinc-300">
                    {t("N ap prepare videyo a... sa ka pran yon minit.")} <span className="tabular-nums text-zinc-500">{elapsed} s</span>
                  </div>
                )}
                {video.step === "ready" && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {canShareFiles && (
                      <button
                        type="button"
                        onClick={() => shareOrDownload(video.url, "share")}
                        disabled={busyFile}
                        className="flex items-center justify-center gap-2 rounded-xl bg-[#FFD700] px-4 py-3 text-sm font-bold text-black transition hover:bg-[#ffe34d] disabled:opacity-60"
                      >
                        <Icon d={I.share} />
                        {t("Pataje videyo a")}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => shareOrDownload(video.url, "download")}
                      disabled={busyFile}
                      className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition disabled:opacity-60 ${
                        canShareFiles ? "border border-zinc-700 text-white hover:border-zinc-500" : "bg-[#FFD700] text-black hover:bg-[#ffe34d] sm:col-span-2"
                      }`}
                    >
                      <Icon d={I.download} />
                      {busyFile ? t("Ap prepare...") : t("Telechaje videyo a")}
                    </button>
                    <p className="text-xs text-zinc-500 sm:col-span-2">
                      {canShareFiles
                        ? t("Chwazi TikTok oswa Instagram nan lis la. Tèks la kopye: kole l lè w ap pibliye videyo a.")
                        : t("Tèks la ap kopye otomatikman: kole l lè w ap pibliye videyo a.")}
                    </p>
                    {shareHint && <p className="text-xs text-amber-300 sm:col-span-2" role="status">{shareHint}</p>}
                  </div>
                )}
                {video.step === "error" && (
                  <div className="rounded-xl bg-red-950/40 px-4 py-3 text-sm text-red-200" role="alert">
                    {video.message}{" "}
                    <button type="button" onClick={makeVideo} className="font-semibold text-white underline underline-offset-4">
                      {t("Eseye ankò")}
                    </button>
                  </div>
                )}
              </section>

              {/* Link */}
              <section aria-labelledby="share-link">
                <h4 id="share-link" className="text-sm font-semibold text-white">{t("Ki kote w ap pataje l?")}</h4>
                <div className="mt-2 grid grid-cols-4 gap-1 rounded-lg bg-zinc-800/80 p-0.5" role="group">
                  {PLATFORMS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPlatform(p.id)}
                      aria-pressed={platform === p.id}
                      className={`truncate rounded-md px-2 py-1.5 text-xs font-semibold transition ${platform === p.id ? "bg-zinc-100 text-black" : "text-zinc-400 hover:text-white"}`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 py-1.5 pl-3 pr-1.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-300">{link.replace(/^https:\/\//, "")}</span>
                  <button
                    type="button"
                    onClick={() => copy(link, "link")}
                    className="flex shrink-0 items-center gap-1.5 rounded-md bg-zinc-800 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-zinc-700"
                  >
                    <Icon d={copied === "link" ? I.check : I.copy} className="h-3.5 w-3.5" />
                    {copied === "link" ? t("Kopye!") : t("Kopye lyen an")}
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-zinc-500">{t("Chak lyen di w ki kote moun k ap koute w yo soti.")}</p>
              </section>

              {/* Caption */}
              <section>
                <div className="flex items-center justify-between">
                  <label htmlFor="share-caption" className="text-sm font-semibold text-white">{t("Tèks pou mete avè l")}</label>
                  <button
                    type="button"
                    onClick={() => copy(caption, "caption")}
                    className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                  >
                    <Icon d={copied === "caption" ? I.check : I.copy} className="h-3.5 w-3.5" />
                    {copied === "caption" ? t("Kopye!") : t("Kopye tèks la")}
                  </button>
                </div>
                <textarea
                  id="share-caption"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  rows={3}
                  className="mt-2 w-full resize-none rounded-lg border border-zinc-800 bg-zinc-950/60 p-3 text-sm leading-relaxed text-zinc-100 focus:border-zinc-600 focus:outline-none"
                />
              </section>
            </div>
          </div>

          {/* Settings */}
          <div className="mt-6 flex items-center justify-between gap-4 border-t border-zinc-800 pt-4">
            <div>
              <p className="text-sm text-zinc-300">{t("Pèmèt pataj videyo")}</p>
              <p className="text-xs text-zinc-500">{t("Lè l fèmen, pèsonn pa ka fè videyo ak chante sa a.")}</p>
            </div>
            <input
              type="checkbox"
              role="switch"
              checked={settings.enabled}
              disabled={saving}
              aria-label={t("Pèmèt pataj videyo")}
              onChange={(e) => save(e.target.checked, settings.highlight)}
              className="h-5 w-9 shrink-0 cursor-pointer appearance-none rounded-full bg-zinc-700 transition before:block before:h-4 before:w-4 before:translate-x-0.5 before:translate-y-0.5 before:rounded-full before:bg-white before:transition checked:bg-[#FFD700] checked:before:translate-x-[18px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD700]"
            />
          </div>
        </>
      )}
    </div>
  );
}
