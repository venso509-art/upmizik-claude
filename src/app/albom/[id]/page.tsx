import type { Metadata } from "next";
import { tk } from "@/lib/i18n/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SONG_SELECT, formatDuration, toTrack, type SongRow } from "@/lib/songs";
import { PlayAllButton, TrackList } from "@/components/TrackList";
import { SafeImage } from "@/components/SafeImage";
import { ShareLinkButton } from "@/components/donate/ShareLinkButton";
import { releaseShareText } from "@/lib/shareMessages";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { RELEASE_LABELS, type ReleaseKind } from "@/lib/releases";
import { BuyButton } from "@/components/sales/BuyButton";
import { loadSaleMap } from "@/lib/sales";
import { getT } from "@/lib/i18n/server";
import { displayTitle } from "@/lib/displayTitle";

type Props = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type ReleaseRow = {
  id: string;
  title: string;
  kind: ReleaseKind;
  created_at: string;
  artist_id: string;
  artist: { display_name: string; is_verified: boolean } | { display_name: string; is_verified: boolean }[] | null;
};

async function getRelease(id: string) {
  if (!UUID_RE.test(id)) return null;
  const supabase = await createClient();
  const { data: release } = await supabase
    .from("releases")
    .select("id, title, kind, created_at, artist_id, artist:profiles!releases_artist_id_fkey(display_name, is_verified)")
    .eq("id", id)
    .maybeSingle<ReleaseRow>();
  if (!release) return null;
  const { data: rows } = await supabase
    .from("songs")
    .select(`${SONG_SELECT}, track_number`)
    .eq("release_id", id)
    .is("archived_at", null)
    .order("track_number", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
    .returns<(SongRow & { track_number: number | null })[]>();
  const artist = Array.isArray(release.artist) ? release.artist[0] : release.artist;
  // 🛒 Vant (null si migration vant lan poko kouri)
  const { data: sale } = await supabase.from("releases").select("sale_price, sell_tracks").eq("id", id).maybeSingle<{ sale_price: number | null; sell_tracks: boolean }>();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: bought } = user
    ? await supabase.from("music_purchases").select("id").eq("buyer_id", user.id).eq("release_id", id).maybeSingle()
    : { data: null };
  const ownerView = user?.id === release.artist_id;
  const saleMap = await loadSaleMap(supabase, (rows ?? []).map((s) => s.id), ownerView ? null : user?.id ?? null);
  const songSales = ownerView ? Object.fromEntries(Object.entries(saleMap).map(([k, v]) => [k, { ...v, mine: true }])) : saleMap;
  return { release, artist, sale, songSales, userId: user?.id ?? null, owned: !!bought, songs: rows ?? [], tracks: (rows ?? []).map((s) => toTrack(supabase, s)) };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const t = await getT();
  const data = await getRelease(params.id);
  if (!data) return { title: `${t("Piblikasyon pa jwenn")} | UpMizik` };
  const label = RELEASE_LABELS[data.release.kind].label;
  const title = `${displayTitle(data.release.title)} (${label}) – ${data.artist?.display_name ?? "Atis"} | UpMizik`;
  const description = t("{kind} {name}: {n} chante. Koute l gratis sou UpMizik.", { kind: label, name: data.artist?.display_name ?? "", n: data.tracks.length });
  const image = data.tracks.find((t) => t.coverUrl)?.coverUrl;
  return { title, description, openGraph: { title, description, images: [{ url: image ?? "/og.jpg" }] } };
}

export default async function ReleasePage(props: Props) {
  const params = await props.params;
  const t = await getT();
  const data = await getRelease(params.id);
  if (!data) notFound();
  const { release, artist, songs, tracks, sale, songSales, userId, owned } = data;
  const label = RELEASE_LABELS[release.kind];
  const cover = tracks.find((t) => t.coverUrl)?.coverUrl ?? null;
  const plays = Object.fromEntries(songs.map((s) => [s.id, Number(s.listen_count)]));
  const totalPlays = songs.reduce((t, s) => t + Number(s.listen_count), 0);
  const totalSeconds = songs.reduce((t, s) => t + (s.duration_seconds ?? 0), 0);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <section className="flex flex-col items-center gap-6 text-center sm:flex-row sm:items-end sm:text-left">
        <div className="h-56 w-56 shrink-0 overflow-hidden rounded-md shadow-[0_8px_40px_rgba(0,0,0,0.6)]">
          <SafeImage
            src={cover}
            alt={displayTitle(release.title)}
            className="h-full w-full object-cover"
            fallback={
              <span className="flex h-full w-full items-center justify-center bg-zinc-800 text-zinc-500">
                <svg viewBox="0 0 24 24" className="h-16 w-16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
              </span>
            }
          />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-medium text-zinc-400">{label.label}</p>
          <h1 className="mt-2 break-words text-4xl font-bold tracking-tight text-white sm:text-6xl">{displayTitle(release.title)}</h1>
          <p className="mt-3 text-sm text-zinc-300">
            <Link href={`/atis/${release.artist_id}`} className="font-semibold text-white hover:underline">
              {artist?.display_name ?? t("Atis")}
              {artist?.is_verified && <VerifiedBadge />}
            </Link>
            {" · "}
            {new Date(release.created_at).getFullYear()} · {t("{n} chante", { n: tracks.length })}
            {totalSeconds > 0 && ` · ${Math.round(totalSeconds / 60)} min`} · {t("{n} ekout", { n: totalPlays.toLocaleString("fr-HT") })}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3 sm:justify-start">
            {tracks.length > 0 && <PlayAllButton tracks={tracks} label={tk("Jwe tout")} />}
            <ShareLinkButton
              path={`/albom/${release.id}`}
              label={tk("Pataje")}
              title={`${displayTitle(release.title)} – ${artist?.display_name ?? ""} sou UpMizik`}
              text={releaseShareText(label.label, displayTitle(release.title), artist?.display_name ?? t("atis la"))}
            />
            {sale?.sale_price && userId !== release.artist_id ? (
              <BuyButton kind="release" id={release.id} price={sale.sale_price} title={displayTitle(release.title)} artistName={artist?.display_name ?? t("Atis")} owned={owned} loggedIn={!!userId} />
            ) : null}
          </div>
          {sale?.sale_price ? (
            <p className="mt-3 text-xs text-zinc-500">
              {sale.sell_tracks ? t("Ou ka achte tout pwojè a, oswa chak chante apa sou paj chante a.") : t("Pwojè sa a vann an antye sèlman.")}
            </p>
          ) : null}
        </div>
      </section>

      <section className="mt-10">
        {tracks.length > 0 ? (
          <TrackList tracks={tracks} plays={plays} sales={songSales} loggedIn={!!userId} />
        ) : (
          <p className="rounded-xl border border-dashed border-zinc-800 p-10 text-center text-zinc-400">
            {t("Pa gen chante nan {kind} sa a pou kounye a.", { kind: label.label })}
          </p>
        )}
        {totalSeconds > 0 && <p className="mt-4 text-right text-xs text-zinc-500">Dire total: {formatDuration(totalSeconds)}</p>}
      </section>
    </div>
  );
}
