import type { Metadata } from "next";
import { tk } from "@/lib/i18n/core";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SONG_SELECT, toTrack, type SongRow } from "@/lib/songs";
import { PlayAllButton, TrackList } from "@/components/TrackList";
import { DonateButton } from "@/components/donate/DonateButton";
import { loadSaleMap } from "@/lib/sales";
import { SafeImage } from "@/components/SafeImage";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { VerifiedCorner } from "@/components/VerifiedCorner";
import { ProBadge } from "@/components/pro/ProBadge";
import { artistShareText } from "@/lib/shareMessages";
import { Medal } from "@/components/badges/Medal";
import { StatusRing } from "@/components/status/StatusRing";
import { liveStatusIds } from "@/lib/statuses";
import { liveNowMap } from "@/lib/liveNow";
import { LiveBadge } from "@/components/live/LiveBadge";
import { BoostBadge } from "@/components/boost/BoostBadge";
import { isBoostActive } from "@/lib/boost";
import { isPro } from "@/lib/pro";
import { ArtistSocialLinks } from "@/components/artist/ArtistSocialLinks";
import { ArtistProfileHero } from "@/components/artist/ArtistProfileHero";
import { computeTrophies, type TrophyStats } from "@/lib/trophies";
import { formatPlays } from "@/lib/levels";
import { RELEASE_LABELS, type ReleaseKind } from "@/lib/releases";
import { LineIcon } from "@/components/LineIcon";
import { getT } from "@/lib/i18n/server";
import { getLang } from "@/lib/i18n/server";
import { locale } from "@/lib/i18n/core";
import { CoverImage } from "@/components/CoverImage";
import { loadReels } from "@/lib/reels";

type Props = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Artist = {
  id: string;
  display_name: string;
  bio: string | null;
  avatar_url: string | null;
  created_at: string;
  is_verified?: boolean;
  location?: string | null;
  influences?: string | null;
  vision?: string | null;
  youtube_url?: string | null;
  instagram_url?: string | null;
  tiktok_url?: string | null;
  whatsapp_url?: string | null;
  banner_url?: string | null; // foto kouvèti a
  pro_until?: string | null; // Pwofil Pro
  featured_song_id?: string | null;
  handle?: string | null; // lyen kout upmizik.com/@non (atis Pro)
};

const BASE_COLUMNS = "id, display_name, bio, avatar_url, created_at, is_verified";
const EXTRA_COLUMNS = "location, influences, vision, youtube_url, instagram_url";

async function getArtist(id: string): Promise<Artist | null> {
  if (!UUID_RE.test(id)) return null;
  const supabase = await createClient();
  const query = (columns: string) =>
    supabase.from("profiles").select(columns).eq("id", id).eq("role", "artist").is("archived_at", null).maybeSingle<Artist>();

  // Si nouvo kolòn yo poko egziste (migration poko kouri), eseye ak mwens kolòn
  for (const columns of [
    `${BASE_COLUMNS}, ${EXTRA_COLUMNS}, banner_url, tiktok_url, whatsapp_url, pro_until, featured_song_id, handle`,
    `${BASE_COLUMNS}, ${EXTRA_COLUMNS}, banner_url, tiktok_url, whatsapp_url, pro_until, featured_song_id`,
    `${BASE_COLUMNS}, ${EXTRA_COLUMNS}, banner_url, tiktok_url, whatsapp_url`,
    `${BASE_COLUMNS}, ${EXTRA_COLUMNS}, banner_url`,
    `${BASE_COLUMNS}, ${EXTRA_COLUMNS}`,
  ]) {
    const res = await query(columns);
    if (!res.error) return res.data;
  }
  return (await query(BASE_COLUMNS)).data;
}

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

// SEO + aperçu WhatsApp/Facebook: foto kouvèti a (oswa avatar la) parèt lè moun pataje lyen an
export async function generateMetadata(props: Props): Promise<Metadata> {
  const params = await props.params;
  const t = await getT();
  const artist = await getArtist(params.id);
  if (!artist) return { title: `${t("Atis pa jwenn")} | UpMizik` };
  const title = `${artist.display_name} | UpMizik`;
  const bio = artist.bio?.replace(/\s+/g, " ").trim();
  const description = bio
    ? bio.length > 150
      ? `${bio.slice(0, 147)}…`
      : bio
    : t("Koute mizik {name} sou UpMizik, platfòm mizik 100% ayisyen. Sipòte atis la dirèkteman.", { name: artist.display_name });
  const image = artist.banner_url || artist.avatar_url;
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "profile",
      siteName: "UpMizik",
      images: [{ url: image ?? "/og.jpg", alt: artist.display_name }],
    },
    twitter: { card: "summary_large_image", title, description, images: [image ?? "/og.jpg"] },
  };
}

// Kat yon seksyon (kolòn bò kote a, ak biyografi a)
function SideCard({ title, children }: { icon?: string; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl bg-zinc-900 p-5">
      <h2 className="font-bold text-white">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

// Mesaj lè yon seksyon vid: vizitè a wè yon ti fraz; atis la wè yon bouton pou l ranpli l
function Empty({ isOwner, text, cta, href }: { isOwner: boolean; text: string; cta: string; href: string }) {
  return isOwner ? (
    <Link
      href={href}
      className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-zinc-700 px-4 py-4 text-sm font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white"
    >
      {cta}
    </Link>
  ) : (
    <p className="text-sm italic text-zinc-400">{text}</p>
  );
}

export default async function ArtistPage(props: Props) {
  const params = await props.params;
  const t = await getT();
  const artist = await getArtist(params.id);
  if (!artist) notFound();

  const supabase = await createClient();
  const [{ data: rows }, { data: { user } }, { data: trophyRows }, { data: releaseRows }] = await Promise.all([
    supabase
      .from("songs")
      .select(SONG_SELECT)
      .eq("artist_id", artist.id)
      .is("archived_at", null)
      .order("created_at", { ascending: false })
      .returns<SongRow[]>(),
    supabase.auth.getUser(),
    // Si migration trofe a poko kouri, data = null epi seksyon an montre mesaj vid la
    supabase.rpc("artist_trophy_stats", { p_artist: artist.id }),
    // Diskografi: EP, Mixtape, Album (vid si migration piblikasyon an poko kouri)
    supabase
      .from("releases")
      .select("id, title, kind, created_at, songs(cover_path, track_number, archived_at)")
      .eq("artist_id", artist.id)
      .order("created_at", { ascending: false }),
  ]);

  type RelSong = { cover_path: string | null; track_number: number | null; archived_at: string | null };
  const discography = ((releaseRows ?? []) as { id: string; title: string; kind: ReleaseKind; created_at: string; songs: RelSong[] }[])
    .map((r) => {
      const live = (r.songs ?? []).filter((s) => !s.archived_at).sort((a, b) => (a.track_number ?? 99) - (b.track_number ?? 99));
      const coverPath = live.find((s) => s.cover_path)?.cover_path ?? null;
      return {
        id: r.id,
        title: r.title,
        kind: r.kind,
        year: new Date(r.created_at).getFullYear(),
        count: live.length,
        coverUrl: coverPath ? supabase.storage.from("covers").getPublicUrl(coverPath).data.publicUrl : null,
      };
    })
    .filter((r) => r.count > 0);

  const songs = rows ?? [];
  const tracks = songs.map((s) => toTrack(supabase, s));
  const plays = Object.fromEntries(songs.map((s) => [s.id, Number(s.listen_count)]));
  const isOwnerView = user?.id === artist.id;
  // 🧺 Chante an vant: bouton Achte akote yo (pa pou atis la li menm)
  const saleMap = await loadSaleMap(supabase, songs.map((s) => s.id), isOwnerView ? null : user?.id ?? null);
  // Sou pwòp pwofil li, atis la wè yon etikèt « an vant » (li pa ka achte pwòp mizik li)
  const sales = isOwnerView ? Object.fromEntries(Object.entries(saleMap).map(([k, v]) => [k, { ...v, mine: true }])) : saleMap;
  const totalPlays = songs.reduce((sum, s) => sum + Number(s.listen_count), 0);
  // POPILÈ: 5 chante ki pi koute yo
  const popular = [...songs]
    .sort((a, b) => Number(b.listen_count) - Number(a.listen_count))
    .slice(0, 5)
    .map((s) => tracks.find((t) => t.id === s.id)!)
    .filter(Boolean);
  // Atis Pro: chante an vedèt li anlè paj la
  const pro = isPro(artist.pro_until);
  const featured = pro && artist.featured_song_id ? tracks.find((t) => t.id === artist.featured_song_id) ?? null : null;
  const trophyStats = ((trophyRows ?? []) as TrophyStats[])[0] ?? null;
  const allTrophies = trophyStats ? computeTrophies(trophyStats) : [];
  const earned = allTrophies.filter((t) => t.earned);

  const isOwner = user?.id === artist.id;
  const [statusMap, liveMap] = await Promise.all([liveStatusIds(supabase, [artist.id]), liveNowMap(supabase)]);
  const statusIds = statusMap[artist.id] ?? [];
  const reels = await loadReels(supabase, { userId: user?.id ?? null, artistId: artist.id, limit: 12 });
  const liveId = liveMap[artist.id];
  // Pwochen live atis la anonse (si dat la poko pase); erè = migration poko kouri
  const [{ data: nextLive }, { data: boostRow }, { data: followerCount }, { data: myFollow }] = await Promise.all([
    supabase.from("profiles").select("next_live_at, next_live_title").eq("id", artist.id).maybeSingle(),
    // 🔥 Pwofil boosted (erè = migration boost la poko kouri)
    supabase.from("profiles").select("is_boosted, boost_expires_at").eq("id", artist.id).maybeSingle(),
    // Abònman (atis Pro): kantite abone + èske moun ki konekte a abone deja
    supabase.rpc("follower_count", { p_artist: artist.id }),
    user && user.id !== artist.id
      ? supabase.from("artist_follows").select("artist_id").eq("follower_id", user.id).eq("artist_id", artist.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  // Artist Contest: antre aktif atis la mwa sa a (vid = li pa ladan l, oswa migration an poko kouri)
  const { data: contestRows } = await supabase.rpc("contest_active_entry", { p_artist: artist.id });
  const contest = ((contestRows ?? []) as { entry_id: string; song_id: string; total_usd: number }[])[0];
  const contestSong = contest ? songs.find((s) => s.id === contest.song_id) : undefined;
  const boosted = isBoostActive(boostRow?.is_boosted, boostRow?.boost_expires_at);
  const nextLiveAt = !liveId && nextLive?.next_live_at && new Date(nextLive.next_live_at) > new Date() ? (nextLive.next_live_at as string) : null;
  const name = artist.display_name;
  const initials = initialsOf(name);
  const hasSocial = !!(artist.youtube_url || artist.instagram_url || artist.tiktok_url || artist.whatsapp_url);

  // Pwogresyon pwofil la (atis la sèlman)
  const checklist = [
    { done: !!artist.avatar_url, label: t("Foto pwofil"), href: "/pwofil#foto" },
    { done: !!artist.banner_url, label: t("Foto kouvèti"), href: "/pwofil#kouveti" },
    { done: !!artist.bio, label: t("Biyografi"), href: "/pwofil#bio" },
    { done: !!artist.location, label: t("Vil ou"), href: "/pwofil#bio" },
    { done: !!artist.influences, label: t("Enspirasyon"), href: "/pwofil#mizik" },
    { done: !!artist.vision, label: t("Vizyon"), href: "/pwofil#mizik" },
    { done: songs.length > 0, label: t("Premye chante"), href: "/upload" },
    { done: hasSocial, label: t("Rezo sosyal"), href: "/pwofil#lyen" },
  ];
  const percent = Math.round((checklist.filter((c) => c.done).length / checklist.length) * 100);
  const missing = checklist.filter((c) => !c.done);

  const avatarFallback = (
    <span className="flex h-full w-full items-center justify-center bg-zinc-800 text-4xl font-bold text-zinc-300">
      {initials}
    </span>
  );

  return (
    <>
      {/* ===== 0. PWOGRESYON (atis la sèlman) ===== */}
      {isOwner && percent < 100 && (
        <div className="border-b border-zinc-800 bg-zinc-900/70">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <p className="text-sm font-semibold text-white">
              {t("Pwofil ou ranpli")} <span className="text-citron-300">{percent}%</span>
            </p>
            <div className="h-2 min-w-[8rem] flex-1 overflow-hidden rounded-full bg-zinc-800" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-citron-400" style={{ width: `${percent}%` }} />
            </div>
            <Link href={missing[0].href} className="text-sm font-medium text-citron-300 hover:text-citron-200">
              {t("Pwochen: {item}", { item: missing[0].label })}
            </Link>
          </div>
        </div>
      )}

      {/* ===== 1. BANYÈ ===== */}
      <section className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10">
          <SafeImage
            src={artist.banner_url}
            alt=""
            className="h-full w-full object-cover"
            fallback={
              // Pa gen kouvèti: gradyan UpMizik ak inisyal atis la an gwo
              <div className="h-full w-full bg-zinc-900" />
            }
          />
          {/* Fonse anba a pou tèks la toujou li byen */}
          <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/60 to-zinc-950/10" />
        </div>

        <div className="mx-auto flex max-w-6xl flex-col items-center gap-8 px-4 pb-8 pt-20 text-center sm:flex-row sm:gap-14 sm:pt-28 sm:text-left lg:gap-20">
          {/* Gwo foto wonn + liy jòn koube ak ikòn aksyon yo (Koute, Abone, Kado, Pataje, Live) */}
          <ArtistProfileHero
            photo={
              <div className="relative">
                {/* Wonn vèt + klike = stati atis la (si l gen stati vivan) */}
                <StatusRing artist={{ id: artist.id, name, avatarUrl: artist.avatar_url, verified: artist.is_verified }} statusIds={statusIds}>
                  {/* Wònn degrade UpMizik la (jòn ki fonn dousman nan transparan) ozalantou foto a */}
                  <div className="h-48 w-48 rounded-full bg-gradient-to-tr from-[#FBBF24]/70 via-[#FBBF24]/15 via-40% to-transparent to-75% p-[4px] shadow-[0_8px_40px_rgba(0,0,0,0.5)] sm:h-56 sm:w-56 lg:h-64 lg:w-64">
                    <div className="h-full w-full overflow-hidden rounded-full border-4 border-zinc-950 bg-zinc-950">
                      <SafeImage src={artist.avatar_url} alt={name} className="h-full w-full object-cover" fallback={avatarFallback} />
                    </div>
                  </div>
                </StatusRing>
                <VerifiedCorner show={artist.is_verified} size="xl" position="bottom-2.5 right-2.5 sm:bottom-4 sm:right-4" />
                {/* An live kounye a: wonn wouj k ap bat + badj LIVE */}
                {liveId && (
                  <Link href={`/live/${liveId}`} className="absolute inset-0 rounded-full ring-4 ring-red-600" aria-label={t("Gade live la")}>
                    <LiveBadge size="md" className="absolute -bottom-2 left-1/2 -translate-x-1/2" />
                  </Link>
                )}
              </div>
            }
            artistId={artist.id}
            artistName={name}
            tracks={popular.length ? [...popular, ...tracks.filter((t) => !popular.includes(t))] : tracks}
            pro={pro}
            userId={user?.id ?? null}
            initialFollowing={!!myFollow}
            initialCount={Number(followerCount ?? 0)}
            liveId={liveId}
            share={{ path: artist.handle ? `/@${artist.handle}` : `/atis/${artist.id}`, title: `${name} sou UpMizik`, text: artistShareText(name, isOwner) }}
          />
          <div className="min-w-0 pt-4 sm:pt-0">
            {artist.is_verified && (
              <p className="inline-flex items-center gap-1.5 text-sm font-medium text-zinc-200">
                <VerifiedBadge className="!ml-0" /> {t("Kont verifye")}
              </p>
            )}
            <h1 className="mt-2 break-words text-4xl font-bold tracking-tight text-white sm:text-6xl lg:text-7xl">
              {name}
              {/* Badj la bò kote non an, tankou sou gwo rezo sosyal yo */}
              {artist.is_verified && <VerifiedBadge size="lg" className="ml-2 align-middle" />}
              {pro && <ProBadge size="md" className="ml-2 align-middle" />}
              {boosted && <BoostBadge size="md" className="ml-2 align-middle" />}
            </h1>
            <p className="mt-3 text-sm text-zinc-300 sm:text-base">
              <span className="font-semibold text-white">{totalPlays.toLocaleString("fr-HT")}</span> {t("ekout total")}
              {artist.location && <> · {artist.location}</>}
            </p>
            {nextLiveAt && (
              <p className="mt-3 inline-flex items-center gap-2 text-sm text-zinc-300">
                <span className="h-2 w-2 rounded-full bg-red-500" />
                <span>
                  {t("Pwochen live:")}{" "}
                  <span className="font-semibold text-white">
                    {new Date(nextLiveAt).toLocaleString(locale(await getLang()), { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "America/Port-au-Prince" })}
                  </span>
                  {nextLive?.next_live_title && <> · {nextLive.next_live_title}</>}
                </span>
              </p>
            )}
            {isOwner && !artist.banner_url && (
              <Link href="/pwofil#kouveti" className="mt-3 inline-block text-sm font-medium text-citron-300 hover:text-citron-200">
                {t("Ajoute yon foto kouvèti")}
              </Link>
            )}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4">
        {/* ===== 2. RESO SOSYAL (Koute, Abone, Kado, Pataje yo sou liy jòn nan anlè a) ===== */}
        <div className="flex flex-wrap items-center justify-center gap-3 py-4 sm:justify-start">
          <ArtistSocialLinks
            links={{ youtube: artist.youtube_url, instagram: artist.instagram_url, tiktok: artist.tiktok_url, whatsapp: artist.whatsapp_url }}
          />
          {isOwner && !hasSocial && (
            <Link href="/pwofil#lyen" className="rounded-full border border-dashed border-zinc-600 px-4 py-2 text-sm text-zinc-400 hover:text-white">
              {t("Ajoute rezo sosyal ou")}
            </Link>
          )}
          {isOwner && (
            <Link href="/pwofil" className="ml-auto hidden rounded-full border border-zinc-700 px-4 py-2 text-sm text-zinc-300 transition hover:text-white sm:inline-block">
              {t("Modifye pwofil")}
            </Link>
          )}
        </div>

        <div className="grid gap-8 pb-16 pt-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {/* ===== KOLÒN PRENSIPAL ===== */}
          <div className="min-w-0 space-y-10">
            {/* ARTIST CONTEST: atis la nan konkou mwa a */}
            {contest && contestSong && (
              <section aria-label="Artist Contest" className="rounded-xl border border-citron-400/50 bg-zinc-900 p-5">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="min-w-0 flex-1">
                    <Link href={`/artist-contest?atis=${artist.id}`} className="font-semibold text-white hover:underline">
                      Artist Contest
                    </Link>
                    <p className="mt-0.5 truncate text-sm text-zinc-400">
                      {t("{name} nan konkou mwa sa a ak « {title} »", { name, title: contestSong.title })}
                    </p>
                  </div>
                  {!isOwner && (
                    <DonateButton
                      artistId={artist.id}
                      artistName={name}
                      songId={contest.song_id}
                      songTitle={contestSong.title}
                      contestEntryId={contest.entry_id}
                      label={t("Sipòte")}
                      className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-citron-400 px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-citron-300"
                    />
                  )}
                </div>
                <p className="mt-4 text-sm text-zinc-400">
                  <span className="text-xl font-bold text-white tabular-nums">${Number(contest.total_usd).toLocaleString("en-US", { maximumFractionDigits: 2 })}</span> / $100
                </p>
                <div className="relative mt-2 h-1.5 rounded-full bg-zinc-800" aria-hidden>
                  <div className="h-full rounded-full bg-citron-400" style={{ width: `${Math.min(100, Number(contest.total_usd))}%` }} />
                  <span className="absolute left-1/2 top-1/2 h-3 w-0.5 -translate-y-1/2 rounded bg-zinc-600" />
                </div>
              </section>
            )}
            {/* CHANTE AN VEDÈT (atis Pro) */}
            {featured && (
              <section className="relative overflow-hidden rounded-xl bg-zinc-900 p-5 sm:p-6">
                <div className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
                  <div className="h-40 w-40 shrink-0 overflow-hidden rounded-lg bg-zinc-800 sm:h-36 sm:w-36">
                    <CoverImage coverUrl={featured.coverUrl} artistAvatarUrl={featured.artistAvatarUrl} title={featured.title} alt={featured.title} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{t("An vedèt")}</p>
                    <h2 className="mt-1 break-words text-2xl font-bold text-white sm:text-3xl">{featured.title}</h2>
                    <p className="mt-1 text-sm text-zinc-400">
                      {t("{n} ekout", { n: formatPlays(plays[featured.id] ?? 0) })}{featured.genre ? ` · ${featured.genre}` : ""}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-3 sm:justify-start">
                      <PlayAllButton tracks={[featured, ...tracks.filter((t) => t.id !== featured.id)]} label={tk("Jwe l")} />
                      <Link
                        href={`/chante/${featured.id}`}
                        className="inline-flex items-center rounded-full border border-zinc-700 px-4 py-2.5 text-sm font-medium text-zinc-200 hover:border-white hover:text-white"
                      >
                        {t("Wè chante a")}
                      </Link>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* 3. POPILÈ */}
            <section>
              <h2 className="text-2xl font-bold tracking-tight text-white">{t("Popilè")}</h2>
              <div className="mt-4">
                {popular.length > 0 ? (
                  <TrackList tracks={popular} plays={plays} sales={sales} loggedIn={!!user} />
                ) : (
                  <div className="rounded-xl border border-dashed border-zinc-800 px-6 py-10 text-center">
                    {isOwner ? (
                      <Link href="/upload" className="btn-primary inline-block rounded-full px-6 py-3">
                        {t("Pibliye premye chante w")}
                      </Link>
                    ) : (
                      <p className="text-zinc-300">{t("Premye chante {name} ap rive byento.", { name })}</p>
                    )}
                  </div>
                )}
              </div>
              {tracks.length > 5 && (
                <details className="group mt-4">
                  <summary className="cursor-pointer list-none text-sm font-semibold text-zinc-300 hover:text-white">
                    <span className="group-open:hidden">{t("Wè tout {n} chante yo", { n: tracks.length })}</span>
                    <span className="hidden group-open:inline">{t("Kache")}</span>
                  </summary>
                  <div className="mt-3">
                    <TrackList tracks={tracks} plays={plays} sales={sales} loggedIn={!!user} />
                  </div>
                </details>
              )}
            </section>

            {/* DISKOGRAFI: EP, Mixtape, Album */}
            {discography.length > 0 && (
              <section>
                <h2 className="text-2xl font-bold tracking-tight text-white">{t("Diskografi")}</h2>
                <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {discography.map((r) => (
                    <li key={r.id}>
                      <Link href={`/albom/${r.id}`} className="group block rounded-lg p-3 transition hover:bg-zinc-900">
                        <span className="block aspect-square overflow-hidden rounded-md shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
                          <SafeImage
                            src={r.coverUrl}
                            alt={r.title}
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                            fallback={
                              <span className="flex h-full w-full items-center justify-center bg-zinc-800 text-zinc-500">
                                <LineIcon name="music" className="h-10 w-10" />
                              </span>
                            }
                          />
                        </span>
                        <span className="mt-2 block truncate font-semibold text-white">{r.title}</span>
                        <span className="block text-xs text-zinc-500">
                          {RELEASE_LABELS[r.kind].label} · {r.year} · {t("{n} chante", { n: r.count })}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* REELS: videyo kout atis la */}
            {reels.length > 0 && (
              <section>
                <div className="flex items-baseline justify-between gap-3">
                  <h2 className="text-2xl font-bold tracking-tight text-white">{t("Reels")}</h2>
                  <Link href={`/reels?atis=${artist.id}`} className="text-sm font-medium text-zinc-400 hover:text-white">
                    {t("Wè tout")}
                  </Link>
                </div>
                <ul className="mt-4 grid grid-cols-3 gap-1 sm:gap-2">
                  {reels.map((r) => (
                    <li key={r.id}>
                      <Link href={`/reels?atis=${artist.id}&r=${r.id}`} className="relative block aspect-[9/16] overflow-hidden rounded-md bg-zinc-900">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={r.poster} alt={r.title} loading="lazy" className="h-full w-full object-cover" />
                        <span className="absolute bottom-1.5 left-2 flex items-center gap-1 text-xs font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                          <LineIcon name="heart" className="h-3.5 w-3.5" />
                          {r.likeCount}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* 4. BIYOGRAFI: tèks la sou foto atis la, ak yon fon fonse */}
            <section>
              <h2 className="text-2xl font-bold tracking-tight text-white">{t("Biyografi")}</h2>
              <div className="relative isolate mt-4 overflow-hidden rounded-xl">
                <div className="absolute inset-0 -z-10">
                  <SafeImage
                    src={artist.avatar_url}
                    alt=""
                    className="h-full w-full scale-110 object-cover opacity-40 blur-[2px]"
                    fallback={<div className="h-full w-full bg-zinc-900" />}
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-zinc-950 via-zinc-950/85 to-zinc-950/50" />
                </div>
                <div className="min-h-[12rem] p-6 sm:p-8">
                  {artist.bio ? (
                    <p className="max-w-2xl select-text whitespace-pre-line break-words text-[15px] leading-relaxed text-zinc-200">{artist.bio}</p>
                  ) : (
                    <Empty isOwner={isOwner} text={t("{name} poko rakonte istwa l.", { name })} cta={t("Ekri bio w")} href="/pwofil#bio" />
                  )}
                  <p className="mt-6 text-xs text-zinc-500">{t("Sou UpMizik depi {year}", { year: new Date(artist.created_at).getFullYear() })}</p>
                </div>
              </div>
            </section>
          </div>

          {/* ===== 5. KOLÒN BÒ KOTE ===== */}
          <aside className="space-y-4">
            <SideCard title={t("Atis ki enspire m")}>
              {artist.influences ? (
                <p className="select-text whitespace-pre-line break-words text-sm text-zinc-300">{artist.influences}</p>
              ) : (
                <Empty isOwner={isOwner} text={t("Toujou ap chèche enspirasyon.")} cta={t("Di ki atis ki enspire w")} href="/pwofil#mizik" />
              )}
            </SideCard>
            <SideCard title={t("Vizyon mwen")}>
              {artist.vision ? (
                <p className="select-text whitespace-pre-line break-words text-sm text-zinc-300">{artist.vision}</p>
              ) : (
                <Empty isOwner={isOwner} text="Vizyon an ap prepare nan estidyo a." cta={t("Pataje vizyon w")} href="/pwofil#mizik" />
              )}
            </SideCard>
            <SideCard title={earned.length ? `Trofe (${earned.length})` : t("Trofe")}>
              {earned.length > 0 || (isOwner && allTrophies.length > 0) ? (
                <>
                  <ul className="grid grid-cols-3 gap-x-2 gap-y-4">
                    {earned.map((t) => (
                      <li key={t.id} className="flex flex-col items-center text-center" title={t.description}>
                        <Medal icon={t.icon} tier={t.tier} shape={t.shape} size="md" />
                        <p className="mt-2 text-[11px] font-semibold leading-tight text-white">{t.name}</p>
                      </li>
                    ))}
                  </ul>
                  {/* Atis la sèlman: trofe ki poko genyen yo, ak pwogrè a */}
                  {isOwner && earned.length < allTrophies.length && (
                    <details className="group mt-4">
                      <summary className="cursor-pointer list-none text-xs font-semibold text-zinc-400 hover:text-white">
                        <span className="group-open:hidden">{t("Wè {n} trofe pou debloke", { n: allTrophies.length - earned.length })}</span>
                        <span className="hidden group-open:inline">{t("Kache")}</span>
                      </summary>
                      <ul className="mt-3 space-y-3">
                        {allTrophies
                          .filter((t) => !t.earned)
                          .map((t) => (
                            <li key={t.id} className="flex items-center gap-3">
                              <Medal icon={t.icon} tier={t.tier} shape={t.shape} size="sm" locked />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-zinc-200">{t.name}</p>
                                <p className="truncate text-[11px] text-zinc-500">{t.description}</p>
                                <div className="mt-1 h-1 overflow-hidden rounded-full bg-zinc-800">
                                  <div className="h-full rounded-full bg-citron-400" style={{ width: `${Math.round(t.progress * 100)}%` }} />
                                </div>
                              </div>
                              <span className="shrink-0 text-[11px] tabular-nums text-zinc-500">
                                {t.goal > 1 ? `${t.value.toLocaleString("fr-HT")}/${t.goal.toLocaleString("fr-HT")}` : ""}
                              </span>
                            </li>
                          ))}
                      </ul>
                    </details>
                  )}
                </>
              ) : isOwner ? (
                <Empty isOwner text="" cta={t("Pibliye yon chante pou premye trofe w")} href="/upload" />
              ) : (
                <div className="space-y-3">
                  <p className="text-sm italic text-zinc-400">{t("Premye trofe a tou pre. Sipòte l pou l ka rive!")}</p>
                  <DonateButton artistId={artist.id} artistName={name} label={`Sipòte ${name}`} className="btn-support inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm" />
                </div>
              )}
            </SideCard>
            {totalPlays > 0 && (
              <p className="text-center text-xs text-zinc-500">
                {t("{plays} ekout sou {n} chante", { plays: formatPlays(totalPlays), n: songs.length })}
              </p>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}
