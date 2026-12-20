import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { SongCard } from "@/components/SongCard";
import { GENRES, normalizeGenre } from "@/lib/genres";
import { getTop10, getTop3 } from "@/lib/top";
import { Top10Section } from "@/components/Top10Section";
import { AdBanner, type PublicAd } from "@/components/ads/AdBanner";
import { PromoSection } from "@/components/promos/PromoSection";
import { getActivePromos } from "@/lib/promos";
import { Top3Section } from "@/components/Top3Section";
import { ArtistBubbles, type BubbleArtist } from "@/components/ArtistBubbles";
import { liveStatusIds } from "@/lib/statuses";
import { liveNowMap } from "@/lib/liveNow";
import { Reveal } from "@/components/Reveal";
import { SONG_SELECT, getSongExtras, toTrack, type SongRow } from "@/lib/songs";
import { SocialStrip } from "@/components/social/SocialStrip";
import { withImageUrls, type FeedPost } from "@/lib/posts";
import { sloganForNow } from "@/lib/heroSlogans";
import { loadContest } from "@/lib/contestServer";
import { ContestBubbles } from "@/components/contest/ContestBubbles";

// SEO paj akèy la (ak aperçu lè yon moun pataje lyen an)
const HOME_DESCRIPTION =
  "Mizik nou. Atis nou. Platfòm nou. Premye platfòm mizik 100% ayisyen: koute ak sipòte atis ayisyen yo gratis.";

export const metadata: Metadata = {
  description: HOME_DESCRIPTION,
  openGraph: {
    title: "UpMizik — Mizik nou. Atis nou. Platfòm nou.",
    description: HOME_DESCRIPTION,
    siteName: "UpMizik",
    type: "website",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "UpMizik: Platfòm mizik 100% ayisyen" }],
  },
};

// Wotè ak reta chak ba nan egalizè a (pou yo pa danse ansanm)
export default async function Home({ searchParams }: { searchParams: { jan?: string } }) {
  // Gwo fraz anlè a: yon lòt chak 6 èdtan
  const slogan = sloganForNow();
  // 🎄 Konkou Nwèl (null si migration an poko kouri)
  const contestData = await loadContest().catch(() => null);
  // ?jan=Konpa → montre sèlman chante jan sa a (jiska 24); san jan → 8 dènye chante yo
  // Jan nan lis la OSWA yon jan atis yo ekri yo menm (egz: ?jan=Dancehall)
  const genre = normalizeGenre(searchParams.jan) ?? null;
  const supabase = createClient();
  let songsQuery = supabase.from("songs").select(SONG_SELECT).is("archived_at", null).order("created_at", { ascending: false });
  if (genre) songsQuery = songsQuery.eq("genre", genre);
  // 🔥 Boost: mizik ak pwofil ki peye pou parèt an premye (boost la poko ekspire)
  const nowIso = new Date().toISOString();
  let boostedQuery = supabase
    .from("songs")
    .select(SONG_SELECT)
    .eq("is_boosted", true)
    .gt("boost_expires_at", nowIso)
    .is("archived_at", null)
    .order("boost_expires_at", { ascending: false })
    .limit(8);
  if (genre) boostedQuery = boostedQuery.eq("genre", genre);

  // Vitès: demann ki pa depann youn de lòt yo pati ANSANM (3 vag olye 6+ youn apre lòt)
  // Vag 1: tout sa ki pa bezwen anyen
  const [{ data: rows }, { data: { user } }, top3, { data: adRows }, promos, { data: feedRows }, { data: popularRows }, { data: boostedRows }, { data: boostedArtists }] = await Promise.all([
    songsQuery.limit(genre ? 24 : 8).returns<SongRow[]>(),
    supabase.auth.getUser(),
    getTop3(supabase),
    // RLS la bay sèlman piblisite ki aktif e ki poko ekspire (admin wè tout, kidonk nou refiltre)
    supabase.from("ads").select("id, title, image_path, is_active, starts_at, expires_at").order("created_at", { ascending: false }).limit(20),
    getActivePromos(supabase),
    // Dènye pòs Sosyal yo (si yon migration poko kouri, data = null epi seksyon an vid)
    supabase.rpc("social_feed", { p_limit: 12 }),
    supabase.rpc("popular_artists", { p_limit: 15 }),
    boostedQuery.returns<SongRow[]>(),
    supabase
      .from("profiles")
      .select("id, display_name, avatar_url, is_verified")
      .eq("is_boosted", true)
      .gt("boost_expires_at", nowIso)
      .eq("role", "artist")
      .eq("status", "approved")
      .is("archived_at", null)
      .limit(10),
  ]);
  // Mizik boosted yo an premye, epi rès lis la (san doublon)
  const boostedSongs = (boostedRows ?? []).map((s) => ({ ...toTrack(supabase, s), boosted: true }));
  const boostedIds = new Set(boostedSongs.map((s) => s.id));
  const songs = [...boostedSongs, ...(rows ?? []).filter((s) => !boostedIds.has(s.id)).map((s) => toTrack(supabase, s))];

  // Vag 2: sa ki bezwen chante yo, moun nan oswa Top 3 a
  const [extras, myArtists, top10, top3Extras, { data: myFollows }] = await Promise.all([
    getSongExtras(supabase, songs.map((s) => s.id), user?.id ?? null),
    user ? supabase.rpc("my_top_artists", { p_limit: 15 }) : Promise.resolve({ data: [] }),
    // Top 10 otomatik la (san mizik ki deja nan Top 3 a)
    getTop10(supabase, top3.entries.map((e) => e.track.id)),
    // Likes, kòmantè ak featuring pou bouton Top 3 yo
    getSongExtras(supabase, top3.entries.map((e) => e.track.id), user?.id ?? null),
    // Atis moun nan abone ladan yo (yo parèt an premye nan sèk yo)
    user
      ? supabase
          .from("artist_follows")
          .select("artist_id, artist:profiles!artist_follows_artist_id_fkey(display_name, avatar_url, is_verified)")
          .eq("follower_id", user.id)
          .order("created_at", { ascending: false })
          .limit(15)
      : Promise.resolve({ data: [] }),
  ]);
  const now = Date.now();
  const ads: PublicAd[] = (adRows ?? [])
    .filter((a) => a.is_active && new Date(a.starts_at).getTime() <= now && (!a.expires_at || new Date(a.expires_at).getTime() > now))
    .slice(0, 10)
    .map((a) => ({ id: a.id, title: a.title, imageUrl: supabase.storage.from("ads").getPublicUrl(a.image_path).data.publicUrl }));

  // Atis moun nan koute plis; si li poko gen istwa, atis ki pi popilè yo
  let bubbles = (myArtists.data ?? []) as BubbleArtist[];
  let bubblesTitle = "🎧 Atis ou koute plis yo";
  if (bubbles.length === 0) {
    bubbles = (popularRows ?? []) as BubbleArtist[];
    bubblesTitle = "🔥 Atis popilè yo";
  }
  // Atis moun nan swiv yo anvan rès yo
  type FollowRow = { artist_id: string; artist: { display_name: string; avatar_url: string | null; is_verified: boolean } | { display_name: string; avatar_url: string | null; is_verified: boolean }[] | null };
  const followed: BubbleArtist[] = ((myFollows ?? []) as FollowRow[]).flatMap((f) => {
    const a = Array.isArray(f.artist) ? f.artist[0] : f.artist;
    return a ? [{ artist_id: f.artist_id, display_name: a.display_name, avatar_url: a.avatar_url, plays: 0, is_verified: a.is_verified }] : [];
  });
  if (followed.length) {
    const followedIds = new Set(followed.map((f) => f.artist_id));
    bubbles = [...followed, ...bubbles.filter((b) => !followedIds.has(b.artist_id))];
  }
  // Pwofil boosted yo an premye nan sèk yo
  const boostedBubbles: BubbleArtist[] = ((boostedArtists ?? []) as { id: string; display_name: string; avatar_url: string | null; is_verified: boolean }[]).map(
    (a) => ({ artist_id: a.id, display_name: a.display_name, avatar_url: a.avatar_url, plays: 0, is_verified: a.is_verified, boosted: true }),
  );
  const boostedArtistIds = new Set(boostedBubbles.map((b) => b.artist_id));
  bubbles = [...boostedBubbles, ...bubbles.filter((b) => !boostedArtistIds.has(b.artist_id))];

  // Vag 3: badj ✓ ak stati vivan (wonn vèt) atis yo nan sèk yo
  const bubbleIds = bubbles.map((b) => b.artist_id);
  const [{ data: verifiedRows }, bubbleStatuses, liveMap] = await Promise.all([
    bubbleIds.length
      ? supabase.from("profiles").select("id").eq("is_verified", true).in("id", bubbleIds)
      : Promise.resolve({ data: [] as { id: string }[] }),
    liveStatusIds(supabase, bubbleIds),
    liveNowMap(supabase),
  ]);
  const verified = new Set((verifiedRows ?? []).map((r) => r.id));
  bubbles = bubbles.map((b) => ({ ...b, is_verified: b.is_verified || verified.has(b.artist_id) }));

  return (
    <>
      {/* ===== HERO: senp, tèks sou fon nwa ===== */}
      <section className="mx-auto max-w-6xl px-4 pb-10 pt-14 md:pb-14 md:pt-20">
        <p className="text-sm font-medium text-zinc-400">Platfòm mizik 100% ayisyen</p>
        <h1 className="mt-3 max-w-3xl text-balance text-4xl font-bold leading-[1.05] tracking-tight text-white sm:text-6xl">
          {slogan.text} <span className="text-citron-400">{slogan.hl}</span>
        </h1>
        <p className="mt-5 max-w-xl text-base text-zinc-400 sm:text-lg">
          Premye platfòm difizyon ayisyen ki konekte atis yo ak fanatik yo dirèkteman. Koute, pataje, epi sipòte atis ou renmen yo.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="#nouvo" className="btn-primary inline-flex items-center gap-2 rounded-full px-6 py-3">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
              <path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l10.8-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z" />
            </svg>
            Koute kounye a
          </a>
          <Link
            href="/enskri?wol=atis"
            className="inline-flex items-center rounded-full border border-zinc-700 px-6 py-3 font-semibold text-white transition hover:border-white"
          >
            Mwen se atis
          </Link>
        </div>
      </section>

      {/* ===== SÈK ATIS YO (tankou estati WhatsApp), anba hero a ===== */}
      <Reveal>
        <ArtistBubbles title={bubblesTitle} artists={bubbles} statuses={bubbleStatuses} lives={liveMap} />
        {/* 🎄 Konkou Nwèl: ekip lekòl yo (parèt sèlman lè gen ekip sou sit la) */}
        {contestData?.contest.published && <ContestBubbles teams={contestData.teams} phase={contestData.contest.phase} />}
      </Reveal>

      {/* ===== RPA: ATIS POU DEKOUVRI ===== */}
      <Reveal>
        <PromoSection promos={promos} />
      </Reveal>

      {/* ===== TOP 3 (admin chwazi) + TOP 10 (otomatik) ===== */}
      <Reveal>
        <Top3Section entries={top3.entries} auto={top3.auto} extras={top3Extras} currentUserId={user?.id ?? null} />
      </Reveal>
      <Reveal>
        <Top10Section entries={top10} />
      </Reveal>

      {/* ===== PIBLISITE ===== */}
      <Reveal>
        <AdBanner ads={ads} />
      </Reveal>

      {/* ===== DÈNYE CHANTE + FILT JAN MIZIK ===== */}
      <section id="nouvo" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16">
        <Reveal>
          <h2 className="text-2xl font-bold text-white">{genre ?? "Nouvo sou UpMizik"}</h2>
          <p className="mt-1 text-sm text-zinc-400">
            {genre ? `${songs.length} chante nan jan sa a.` : "Dènye chante atis yo pataje. Chwazi yon jan pou w filtre yo."}
          </p>

          {/* Bouton jan mizik yo: yon lyen (?jan=...) pou sèvè a filtre e pou lyen an ka pataje */}
          <nav className="mt-6 flex flex-wrap gap-2" aria-label="Filtre pa jan mizik">
            {[null, ...GENRES].map((g) => {
              const active = g === genre;
              return (
                <Link
                  key={g ?? "tout"}
                  href={g ? `/?jan=${encodeURIComponent(g)}#nouvo` : "/#nouvo"}
                  aria-current={active ? "page" : undefined}
                  className={`rounded-full border px-4 py-2 text-sm transition ${
                    active
                      ? "border-white bg-white font-semibold text-zinc-950"
                      : "border-transparent bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-white"
                  }`}
                >
                  {g ?? "Tout"}
                </Link>
              );
            })}
          </nav>
        </Reveal>

        {songs.length > 0 ? (
          <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {songs.map((song, i) => (
              <Reveal key={song.id} delay={(i % 4) * 80}>
                <SongCard song={song} queue={songs} extras={extras[song.id]} currentUserId={user?.id ?? null} />
              </Reveal>
            ))}
          </div>
        ) : (
          <div className="mt-8 rounded-2xl border border-dashed border-zinc-800 px-6 py-16 text-center">
            <p className="font-semibold text-white">{genre ? "Poko gen chante nan jan sa a." : "Poko gen chante."}</p>
            <p className="mt-1 text-sm text-zinc-400">
              {genre ? "Se ou ki ka premye atis ki pibliye yon chante " + genre + "!" : "Se ou ki ka premye atis ki pataje mizik li sou UpMizik!"}
            </p>
            {genre && (
              <Link href="/#nouvo" className="mt-6 inline-block rounded-full bg-zinc-800 px-5 py-2.5 text-sm font-medium text-white hover:bg-zinc-700">
                Wè tout chante yo
              </Link>
            )}
          </div>
        )}
      </section>

      {/* ===== POU ATIS YO ===== */}
      <Reveal as="section" className="mx-auto max-w-6xl px-4 pb-16">
        <div className="relative overflow-hidden rounded-2xl bg-zinc-900 px-8 py-12 md:px-14">
          <h2 className="relative max-w-xl text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Ou se atis? Fè mond lan tande w.
          </h2>
          <ul className="relative mt-6 space-y-2 text-zinc-300">
            <li>✓ Upload chante ou yo gratis</li>
            <li>✓ Pwòp paj atis ou</li>
            <li>✓ Wè konbyen moun ki koute w</li>
          </ul>
          <Link
            href="/enskri?wol=atis"
            className="btn-primary relative mt-8 inline-block rounded-full px-6 py-3"
          >
            Kreye kont atis ou
          </Link>
        </div>
      </Reveal>

      {/* ===== SOSYAL: dènye pòs atis yo ===== */}
      <SocialStrip posts={withImageUrls(supabase, (feedRows ?? []) as FeedPost[])} now={now} />

    </>
  );
}
