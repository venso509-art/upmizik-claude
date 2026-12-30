"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type Hls from "hls.js";
import { useT } from "@/components/LangProvider";
import { LineIcon } from "@/components/LineIcon";
import { createClient } from "@/lib/supabase/client";
import { shareLink } from "@/lib/share";
import { DonateModal } from "@/components/donate/DonateModal";
import { ReelComments } from "@/components/reels/ReelComments";
import { useFollow } from "@/components/FollowButton";
import type { Reel } from "@/lib/reels";

type Props = {
  initial: Reel[];
  userId: string | null;
  isAdmin: boolean;
  canPost: boolean; // approved artist: sees the "+" (the upload page explains Pro)
  query?: { atis?: string; tag?: string };
};

// Same device ID as the music player uses for visitor listens
function visitorId(): string | null {
  try {
    let id = localStorage.getItem("upmizik-visitor");
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
      id = crypto.randomUUID();
      localStorage.setItem("upmizik-visitor", id);
    }
    return id;
  } catch {
    return null;
  }
}

const count = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(".0", "")}k` : String(n));

export function ReelsFeed({ initial, userId, isAdmin, canPost, query }: Props) {
  const { t } = useT();
  const router = useRouter();
  const [reels, setReels] = useState(initial);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const [done, setDone] = useState(initial.length < 20);
  const [comments, setComments] = useState<Reel | null>(null);
  const [gift, setGift] = useState<Reel | null>(null);
  const [menu, setMenu] = useState<Reel | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const loading = useRef(false);

  // Which reel fills the screen
  useEffect(() => {
    const root = listRef.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
        }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-index]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [reels.length]);

  // Load more near the end
  useEffect(() => {
    if (done || loading.current || active < reels.length - 3) return;
    loading.current = true;
    const params = new URLSearchParams({ before: reels[reels.length - 1]?.createdAt ?? "" });
    if (query?.atis) params.set("atis", query.atis);
    if (query?.tag) params.set("tag", query.tag);
    fetch(`/api/reels/feed?${params}`)
      .then((r) => r.json())
      .then((d: { reels: Reel[] }) => {
        setReels((list) => [...list, ...d.reels.filter((n) => !list.some((o) => o.id === n.id))]);
        if (d.reels.length < 10) setDone(true);
      })
      .catch(() => setDone(true))
      .finally(() => {
        loading.current = false;
      });
  }, [active, done, reels, query?.atis, query?.tag]);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 2200);
  };

  const patch = (id: string, p: Partial<Reel>) => setReels((list) => list.map((r) => (r.id === id ? { ...r, ...p } : r)));

  async function toggleLike(r: Reel) {
    if (!userId) return flash(t("Konekte pou w like."));
    const supabase = createClient();
    patch(r.id, { liked: !r.liked, likeCount: Math.max(0, r.likeCount + (r.liked ? -1 : 1)) });
    const { error } = r.liked
      ? await supabase.from("reel_likes").delete().eq("reel_id", r.id).eq("user_id", userId)
      : await supabase.from("reel_likes").insert({ reel_id: r.id, user_id: userId });
    if (error) patch(r.id, { liked: r.liked, likeCount: r.likeCount });
  }

  async function share(r: Reel) {
    const res = await shareLink(`/reels?r=${r.id}`, r.title, t("Gade reel « {title} » {artist} sou UpMizik.", { title: r.title, artist: r.artistName }));
    if (!res) return;
    if (res === "copied") flash(t("Lyen an kopye."));
    const { data } = await createClient().rpc("reel_record_share", { p_reel: r.id });
    if (typeof data === "number") patch(r.id, { shareCount: data });
  }

  async function report(r: Reel) {
    setMenu(null);
    if (!userId) return flash(t("Konekte pou w siyale yon reel."));
    const { error } = await createClient().from("reel_reports").insert({ reel_id: r.id, user_id: userId });
    flash(error && error.code !== "23505" ? t("Nou pa rive voye siyalman an.") : t("Mèsi. Ekip la ap gade reel sa a."));
  }

  async function remove(r: Reel) {
    setMenu(null);
    if (!window.confirm(t("Efase reel sa a nèt?"))) return;
    const res = await fetch(`/api/reels/${r.id}`, { method: "DELETE" });
    if (!res.ok) return flash(t("Nou pa rive efase reel la."));
    setReels((list) => list.filter((x) => x.id !== r.id));
    flash(t("Reel la efase."));
  }

  // Flèch « < » anlè agoch: retounen nan paj anvan an (oswa sou akèy si moun nan te rive dirèk sou yon reel)
  function goBack() {
    const fromSite = typeof document !== "undefined" && document.referrer.startsWith(window.location.origin);
    if (fromSite && window.history.length > 1) router.back();
    else router.push("/");
  }

  return (
    <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] top-0 z-40 bg-black md:relative md:inset-auto md:z-auto md:h-[calc(100dvh-4.5rem)]">
      <button
        type="button"
        onClick={goBack}
        aria-label={t("Retounen")}
        className="absolute left-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-20 flex h-11 w-11 items-center justify-center rounded-full bg-black/40 text-white transition hover:bg-black/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white md:top-4"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m15 18-6-6 6-6" />
        </svg>
      </button>
      <div ref={listRef} className="mx-auto h-full max-w-[min(100%,calc(100dvh*9/16))] snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {reels.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
            <p className="text-lg font-semibold text-white">{t("Poko gen reels.")}</p>
            {canPost && (
              <Link href="/reels/nouvo" className="btn-primary rounded-full px-6 py-3">
                {t("Mete premye reel la")}
              </Link>
            )}
          </div>
        )}
        {reels.map((r, i) => (
          <section key={r.id} data-index={i} className="relative h-full snap-start snap-always">
            <ReelVideo
              reel={r}
              active={i === active}
              load={i === active || i === active + 1}
              muted={muted}
              onToggleMute={() => setMuted((m) => !m)}
              onView={(n) => patch(r.id, { viewCount: n })}
            />

            {/* Text over the video */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-[linear-gradient(to_top,rgba(0,0,0,0.75),transparent)] px-4 pb-5 pt-24 pr-20">
              <Link href={`/atis/${r.artistId}`} className="pointer-events-auto font-semibold text-white hover:underline">
                {r.artistName}
                {r.artistVerified && <LineIcon name="check" className="ml-1 inline h-4 w-4 text-citron-400" />}
              </Link>
              <p className="mt-1 line-clamp-2 text-sm text-zinc-100">{r.title}</p>
              <p className="mt-1 text-xs text-zinc-400">{t("{n} vi", { n: count(r.viewCount) })}</p>
              {r.hashtags.length > 0 && (
                <p className="pointer-events-auto mt-1 flex flex-wrap gap-x-2 text-sm font-medium text-zinc-300">
                  {r.hashtags.map((h) => (
                    <Link key={h} href={`/reels?tag=${encodeURIComponent(h)}`} className="hover:text-white">
                      #{h}
                    </Link>
                  ))}
                </p>
              )}
              {r.songId && (
                <Link
                  href={`/chante/${r.songId}`}
                  className="pointer-events-auto mt-3 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25"
                >
                  <LineIcon name="music" className="h-4 w-4" />
                  {t("Koute sou UpMizik")}
                </Link>
              )}
            </div>

            {/* Actions */}
            <div className="absolute bottom-6 right-2 flex flex-col items-center gap-5 text-white">
              <div className="relative">
                <Link href={`/atis/${r.artistId}`} aria-label={r.artistName} className="block h-11 w-11 overflow-hidden rounded-full bg-zinc-800 ring-2 ring-white">
                  {r.artistAvatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.artistAvatar} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="flex h-full items-center justify-center font-bold text-citron-400">{r.artistName.charAt(0).toUpperCase()}</span>
                  )}
                </Link>
                {userId !== r.artistId && <FollowBadge reel={r} userId={userId} onNeedLogin={() => flash(t("Konekte pou w suiv atis la."))} />}
              </div>
              <ActionButton label={t("Like")} value={count(r.likeCount)} onClick={() => toggleLike(r)}>
                <svg viewBox="0 0 24 24" className={`h-8 w-8 ${r.liked ? "text-red-500" : ""}`} fill={r.liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} aria-hidden>
                  <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2Z" strokeLinejoin="round" />
                </svg>
              </ActionButton>
              <ActionButton label={t("Kòmantè")} value={count(r.commentCount)} onClick={() => setComments(r)}>
                <LineIcon name="comment" className="h-8 w-8" />
              </ActionButton>
              <ActionButton label={t("Voye kado")} value={t("Kado")} onClick={() => (userId ? setGift(r) : flash(t("Konekte pou w voye kado.")))}>
                <LineIcon name="gift" className="h-8 w-8" />
              </ActionButton>
              <ActionButton label={t("Pataje")} value={count(r.shareCount)} onClick={() => share(r)}>
                <LineIcon name="share" className="h-8 w-8" />
              </ActionButton>
              <ActionButton label={t("Plis")} onClick={() => setMenu(r)}>
                <LineIcon name="more" className="h-7 w-7" />
              </ActionButton>
            </div>
          </section>
        ))}
      </div>

      {/* "+" in the middle, above the bottom bar */}
      {canPost && (
        <Link
          href="/reels/nouvo"
          aria-label={t("Mete yon reel")}
          className="absolute bottom-4 left-1/2 flex h-12 w-12 -translate-x-1/2 items-center justify-center rounded-full bg-citron-400 text-zinc-950 shadow-[0_4px_16px_rgba(0,0,0,0.5)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" aria-hidden>
            <path d="M12 5v14M5 12h14" />
          </svg>
        </Link>
      )}

      {notice && (
        <p role="status" className="absolute left-1/2 top-[calc(env(safe-area-inset-top)+1.5rem)] -translate-x-1/2 rounded-full bg-zinc-900 px-4 py-2 text-sm text-white shadow-lg">
          {notice}
        </p>
      )}

      {menu && (
        <Sheet onClose={() => setMenu(null)}>
          {(userId === menu.artistId || isAdmin) && (
            <button type="button" onClick={() => remove(menu)} className="w-full px-5 py-4 text-left font-medium text-red-400 hover:bg-zinc-800">
              {t("Efase reel la")}
            </button>
          )}
          {userId !== menu.artistId && (
            <button type="button" onClick={() => report(menu)} className="w-full px-5 py-4 text-left font-medium text-white hover:bg-zinc-800">
              {t("Siyale reel la")}
            </button>
          )}
          <button type="button" onClick={() => setMenu(null)} className="w-full px-5 py-4 text-left text-zinc-400 hover:bg-zinc-800">
            {t("Anile")}
          </button>
        </Sheet>
      )}

      {comments && (
        <ReelComments
          reel={comments}
          userId={userId}
          isAdmin={isAdmin}
          onClose={() => setComments(null)}
          onCount={(n) => patch(comments.id, { commentCount: n })}
        />
      )}

      {gift && createPortal(<DonateModal artistId={gift.artistId} artistName={gift.artistName} songId={null} songTitle={null} onClose={() => setGift(null)} />, document.body)}
    </div>
  );
}

// Small "+" under the artist's photo, like TikTok: follow without leaving the reel
function FollowBadge({ reel, userId, onNeedLogin }: { reel: Reel; userId: string | null; onNeedLogin: () => void }) {
  const { t } = useT();
  const { following, toggle, pending } = useFollow(reel.artistId, userId, reel.following, 0);
  if (following) return null;
  return (
    <button
      type="button"
      onClick={() => (userId ? toggle() : onNeedLogin())}
      disabled={pending}
      aria-label={t("Suiv {name}", { name: reel.artistName })}
      className="absolute -bottom-2 left-1/2 flex h-5 w-5 -translate-x-1/2 items-center justify-center rounded-full bg-citron-400 text-zinc-950"
    >
      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" aria-hidden>
        <path d="M12 6v12M6 12h12" />
      </svg>
    </button>
  );
}

function ActionButton({ label, value, onClick, children }: { label: string; value?: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="flex flex-col items-center gap-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
      {children}
      {value !== undefined && <span className="text-xs font-semibold tabular-nums">{value}</span>}
    </button>
  );
}

export function Sheet({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Rendered on <body> so it sits above the bottom nav (the feed's own layer is below it)
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/60" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="w-full max-w-md overflow-hidden rounded-t-2xl bg-zinc-900 pb-[env(safe-area-inset-bottom)]" onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>,
    document.body,
  );
}

// One video: HLS (adaptive, up to 4K) through hls.js, or natively on Safari/iOS.
// Only the current and next reel are loaded; the trimmed part (trimStart → trimEnd) loops.
function ReelVideo({
  reel,
  active,
  load,
  muted,
  onToggleMute,
  onView,
}: {
  reel: Reel;
  active: boolean;
  load: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onView: (n: number) => void;
}) {
  const { t } = useT();
  const ref = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [paused, setPaused] = useState(false);
  const start = reel.trimStart ?? 0;
  const end = reel.trimEnd;

  const attach = useCallback(async () => {
    const video = ref.current;
    if (!video || video.dataset.src === reel.hls) return;
    video.dataset.src = reel.hls;
    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = reel.hls;
      return;
    }
    const { default: HlsLib } = await import("hls.js");
    if (!HlsLib.isSupported() || video.dataset.src !== reel.hls) return;
    const hls = new HlsLib({ capLevelToPlayerSize: true, maxBufferLength: 12, startPosition: start });
    hls.loadSource(reel.hls);
    hls.attachMedia(video);
    hlsRef.current = hls;
  }, [reel.hls, start]);

  const detach = useCallback(() => {
    const video = ref.current;
    hlsRef.current?.destroy();
    hlsRef.current = null;
    if (video?.dataset.src) {
      delete video.dataset.src;
      video.removeAttribute("src");
      video.load();
    }
  }, []);

  useEffect(() => {
    if (load) attach();
    else detach();
  }, [load, attach, detach]);

  useEffect(() => () => detach(), [detach]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!active) {
      video.pause();
      return;
    }
    video.currentTime = start;
    video.play().catch(() => setPaused(true));
    setPaused(false);

    // A view counts after 3 seconds of watching (checked again by the database)
    let viewId: string | null = null;
    let cancelled = false;
    const supabase = createClient();
    supabase.rpc("reel_view_start", { p_reel: reel.id, p_visitor: visitorId() }).then(({ data }) => {
      if (typeof data === "string") viewId = data;
    });
    const timer = window.setTimeout(async () => {
      if (cancelled || !viewId || ref.current?.paused) return;
      const { data } = await supabase.rpc("reel_view_confirm", { p_view: viewId });
      if (typeof data === "number" && !cancelled) onView(data);
    }, 3500);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, reel.id]);

  // Keep playback inside the trimmed part
  const onTime = () => {
    const video = ref.current;
    if (!video) return;
    if ((end && video.currentTime >= end) || video.currentTime < start - 0.5) video.currentTime = start;
  };

  const togglePlay = () => {
    const video = ref.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => null);
      setPaused(false);
    } else {
      video.pause();
      setPaused(true);
    }
  };

  return (
    <>
      <video
        ref={ref}
        poster={reel.poster}
        muted={muted}
        loop
        playsInline
        preload="none"
        onClick={togglePlay}
        onTimeUpdate={onTime}
        className="h-full w-full bg-black object-contain"
        aria-label={reel.title}
      />
      {paused && active && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-white/80" aria-hidden>
          <LineIcon name="play" className="h-16 w-16 fill-current" />
        </span>
      )}
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={muted ? t("Mete son an") : t("Koupe son an")}
        className="absolute right-3 top-[calc(env(safe-area-inset-top)+3.5rem)] flex h-11 w-11 items-center justify-center rounded-full bg-black/40 text-white md:top-4"
      >
        {muted ? <LineIcon name="mute" className="h-5 w-5" /> : <LineIcon name="headphones" className="h-5 w-5" />}
      </button>
    </>
  );
}
