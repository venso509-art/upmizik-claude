import { FeaturingLinks } from "@/components/FeaturingLinks";
import { tk } from "@/lib/i18n/core";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SONG_SELECT, formatDuration, getSongExtras, toTrack, type SongRow } from "@/lib/songs";
import { PlayAllButton } from "@/components/TrackList";
import { SongActions } from "@/components/SongActions";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Comments } from "@/components/Comments";
import { loadComments } from "@/lib/comments";
import { isAdmin } from "@/lib/admin";
import { LineIcon } from "@/components/LineIcon";
import { RELEASE_LABELS, type ReleaseKind } from "@/lib/releases";
import { BuyButton } from "@/components/sales/BuyButton";
import { getT } from "@/lib/i18n/server";
import { cardVersion, loadShareSong } from "@/lib/shareCard/server";
import { shareTitle } from "@/lib/shareCard/text";

type Props = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getSong(id: string) {
  if (!UUID_RE.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("songs")
    .select(`${SONG_SELECT}, created_at`)
    .eq("id", id)
    .returns<(SongRow & { created_at: string })[]>()
    .maybeSingle();
  return data;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const t = await getT();
  const song = await getSong(params.id);
  if (!song) return { title: `${t("Chante pa jwenn")} | UpMizik` };
  const artist = toTrack(await createClient(), song).artistName;
  const title = `${song.title} – ${artist} | UpMizik`;
  // Link preview image (1200x630) drawn from the cover; ?v= changes when the title/cover changes
  const share = await loadShareSong(song.id);
  if (!share) return { title };
  const image = { url: `/api/share/card/${song.id}?kind=og&v=${cardVersion(share)}`, width: 1200, height: 630, alt: shareTitle(song.title, artist) };
  const description = t("Koute {title} pa {artist} sou UpMizik.", { title: song.title, artist });
  return {
    title,
    description,
    alternates: { canonical: `/chante/${song.id}` },
    openGraph: { type: "music.song", siteName: "UpMizik", title: shareTitle(song.title, artist), description, url: `/chante/${song.id}`, images: [image] },
    twitter: { card: "summary_large_image", title: shareTitle(song.title, artist), description, images: [image.url] },
  };
}

export default async function SongPage(props: Props) {
  const params = await props.params;
  const t = await getT();
  const song = await getSong(params.id);
  if (!song) notFound();

  const supabase = await createClient();
  const track = toTrack(supabase, song);

  const { data: { user } } = await supabase.auth.getUser();
  const [extras, comments, admin, { data: rel }] = await Promise.all([
    getSongExtras(supabase, [song.id], user?.id ?? null),
    loadComments(supabase, { type: "song", id: song.id }, user?.id ?? null),
    isAdmin(supabase, user?.id),
    // EP / Mixtape / Album chante a fè pati (si migration piblikasyon an poko kouri, data = null)
    supabase.from("songs").select("track_number, streams, release:releases(id, title, kind)").eq("id", song.id).maybeSingle(),
  ]);
  // 🛒 Vant: pri chante a, oswa pri pwojè a si atis la vann li an antye sèlman (null si migration vant lan poko kouri)
  const [{ data: saleRow }, { data: canDl }, { data: counts }] = await Promise.all([
    supabase.from("songs").select("sale_price, release:releases(id, title, sale_price, sell_tracks)").eq("id", song.id).maybeSingle(),
    supabase.rpc("can_download", { p_song: song.id }),
    // ekout = every play; stream = 30 s+ by a logged-in listener (the ones that can pay)
    supabase.rpc("song_public_counts", { p_song_ids: [song.id] }),
  ]);
  const count = (Array.isArray(counts) ? counts[0] : null) as { listens: number; streams: number } | null;
  const listens = count ? Number(count.listens) : Number(song.listen_count ?? 0);
  const streams = count ? Number(count.streams) : 0;
  type SaleRel = { id: string; title: string; sale_price: number | null; sell_tracks: boolean };
  const sale = saleRow as { sale_price: number | null; release: SaleRel | SaleRel[] | null } | null;
  const saleRel = sale ? (Array.isArray(sale.release) ? sale.release[0] : sale.release) : null;
  const projectOnly = !!saleRel?.sale_price && (!saleRel.sell_tracks || !sale?.sale_price);
  const owned = canDl === true;
  type Rel = { id: string; title: string; kind: ReleaseKind };
  const relRow = rel as { track_number: number | null; streams?: number; release: Rel | Rel[] | null } | null;
  const release = relRow ? (Array.isArray(relRow.release) ? relRow.release[0] : relRow.release) : null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <section className="flex flex-col items-center gap-8 text-center sm:flex-row sm:items-end sm:text-left">
        <div className="h-56 w-56 shrink-0 overflow-hidden rounded-md bg-zinc-800 shadow-[0_8px_40px_rgba(0,0,0,0.6)]">
          {track.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={track.coverUrl} alt={track.title} className="h-full w-full object-cover" />
          ) : (
            <span className="flex h-full items-center justify-center text-zinc-500"><LineIcon name="music" className="h-16 w-16" /></span>
          )}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-zinc-400">{release ? t("Chante") : t("Single")}</p>
          {release && (
            <Link
              href={`/albom/${release.id}`}
              className="mt-1 inline-block text-sm text-zinc-300 hover:text-white hover:underline"
            >
              {RELEASE_LABELS[release.kind].label}: {release.title}
              {relRow?.track_number ? `, chante #${relRow.track_number}` : ""}
            </Link>
          )}
          <h1 className="mt-2 break-words text-4xl font-bold tracking-tight text-white sm:text-6xl">{track.title}</h1>
          <p className="mt-3 text-zinc-300">
            <Link href={`/atis/${track.artistId}`} className="font-semibold text-white hover:underline">
              {track.artistName}
              {track.artistVerified && <VerifiedBadge />}
            </Link>
            <FeaturingLinks artists={extras[song.id]?.featuring} className="font-semibold text-white" />
            {track.genre && <> · {track.genre}</>} · {formatDuration(track.durationSeconds)} ·{" "}
            {t("{n} ekout", { n: listens.toLocaleString("fr-HT") })}
            {streams > 0 && <> · {t("{n} stream", { n: streams.toLocaleString("fr-HT") })}</>}
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
            <PlayAllButton tracks={[track]} label={tk("Jwe")} />
            <SongActions
              songId={song.id}
              title={track.title}
              artistId={track.artistId}
              artistName={track.artistName}
              extras={extras[song.id]}
              currentUserId={user?.id ?? null}
              size="lg"
              track={track}
            />
            {user?.id !== song.artist_id && sale?.sale_price && !projectOnly ? (
              <BuyButton kind="song" id={song.id} price={sale.sale_price} title={track.title} artistName={track.artistName} owned={owned} loggedIn={!!user} />
            ) : null}
            {user?.id !== song.artist_id && saleRel?.sale_price ? (
              <BuyButton kind="release" id={saleRel.id} price={saleRel.sale_price} title={saleRel.title} artistName={track.artistName} owned={owned && projectOnly} loggedIn={!!user} />
            ) : null}
          </div>
          {projectOnly && !owned && user?.id !== song.artist_id && (
            <p className="mt-3 text-xs text-zinc-500">{t("Chante sa a vann sèlman ak tout pwojè « {title} » a.", { title: saleRel?.title ?? "" })}</p>
          )}
        </div>
      </section>

      <div id="komante" className="mt-14 scroll-mt-24 rounded-xl bg-zinc-900 p-6">
        <Comments
          target={{ type: "song", id: song.id }}
          comments={comments}
          currentUserId={user?.id ?? null}
          canModerate={user?.id === song.artist_id || admin}
          placeholder={t("Kisa w panse de chante sa a?")}
        />
      </div>
    </div>
  );
}
