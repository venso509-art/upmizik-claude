import type { Metadata } from "next";
import Link from "next/link";
import Image from "next/image";
import { createClient } from "@/lib/supabase/server";
import { ContestTimer } from "@/components/contest/ContestTimer";
import { ContestInviteButton } from "@/components/contest/ContestInviteButton";
import { ContestReserve, type ReserveMode } from "@/components/contest/ContestReserve";
import { ContestCard, type ContestCardData } from "@/components/contest/ContestCard";
import { SONG_SELECT, toTrack, type SongRow } from "@/lib/songs";
import { VerifiedCorner } from "@/components/VerifiedCorner";
import { getT } from "@/lib/i18n/server";

// ===== Artist Contest: paj piblik la (kat "pochèt vinil" yo, nan lòd klasman an) =====
// ?atis=<id>: lyen atis la pataje a. Atis sa a parèt an premye epi fenèt sipò a louvri touswit.

export const dynamic = "force-dynamic";

export async function generateMetadata(props: { searchParams: Promise<{ atis?: string }> }): Promise<Metadata> {
  const t = await getT();
  const description = t("Chak mwa, atis ayisyen yo antre ak yon chante epi fanatik yo sipòte yo. Rive $50 oswa $100 pou yo jwenn plis lajan ak plis vizibilite sou UpMizik.");
  const base: Metadata = { title: "Artist Contest | UpMizik", description };
  // A link to one artist's contest card (?atis=…) previews with that artist's photo
  const { atis } = await props.searchParams;
  if (!atis || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(atis)) return base;
  const { data: artist } = await (await createClient())
    .from("profiles")
    .select("display_name, avatar_url")
    .eq("id", atis)
    .eq("role", "artist")
    .eq("status", "approved")
    .is("archived_at", null)
    .maybeSingle();
  if (!artist) return base;
  const title = `${artist.display_name} · Artist Contest UpMizik`;
  const images = [{ url: artist.avatar_url ?? "/og.jpg", alt: artist.display_name }];
  return {
    title,
    description,
    openGraph: { siteName: "UpMizik", title, description, url: `/artist-contest?atis=${atis}`, images },
    twitter: { card: "summary_large_image", title, description, images: [artist.avatar_url ?? "/og.jpg"] },
  };
}

type Row = {
  entry_id: string;
  artist_id: string;
  artist_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  song_id: string | null;
  song_title: string | null;
  total_usd: number;
  donations: number;
  finalized: boolean;
  tier: number | null;
};

const usd = (n: number) => `$${Number(n).toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

function Avatar({ row, size = "h-12 w-12" }: { row: Row; size?: string }) {
  return (
    <span className={`relative shrink-0 ${size}`}>
      <span className="block h-full w-full overflow-hidden rounded-full bg-zinc-800">
        {row.avatar_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={row.avatar_url} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full items-center justify-center font-bold text-zinc-300">{row.artist_name.charAt(0).toUpperCase()}</span>
        )}
      </span>
      <VerifiedCorner show={row.is_verified} />
    </span>
  );
}

// Minwi (00:00) lè Ayiti pou yon dat "YYYY-MM-DD", an UTC (Ayiti: UTC-5, oswa UTC-4 an ete)
function haitiMidnight(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 5);
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Port-au-Prince", hour: "numeric", hourCycle: "h23" }).format(guess));
  return new Date(guess - h * 3600000);
}

export default async function ArtistContestPage(props: { searchParams: Promise<{ atis?: string; demo?: string; envit?: string }> }) {
  const searchParams = await props.searchParams;
  const t = await getT();
  const supabase = await createClient();
  const [{ data: monthRaw }, { data: startRaw }] = await Promise.all([
    supabase.rpc("contest_current_month"),
    supabase.rpc("contest_start_month"),
  ]);
  const month = typeof monthRaw === "string" ? monthRaw.slice(0, 10) : null;
  // Moun k ap gade a: atis deja? (bwat "Kreye kont atis mwen" la pa parèt pou atis yo)
  const { data: { user } } = await supabase.auth.getUser();
  const { data: me } = user
    ? await supabase.from("profiles").select("role, status").eq("id", user.id).maybeSingle<{ role: string; status: string }>()
    : { data: null };
  const isArtist = me?.role === "artist";
  const reserveMode: ReserveMode = !user ? "guest" : isArtist ? (me?.status === "approved" ? "artist" : "pendingArtist") : "listener";

  // Reservation for the next contest (button "Rezève plas" / "Raple m")
  const [{ data: countRows }, { data: myResRows }, { data: mySongs }] = await Promise.all([
    supabase.rpc("contest_reservation_counts"),
    user ? supabase.rpc("my_contest_reservation") : Promise.resolve({ data: null }),
    reserveMode === "artist" && user
      ? supabase.from("songs").select("id, title").eq("artist_id", user.id).is("archived_at", null).order("created_at", { ascending: false }).limit(200)
      : Promise.resolve({ data: null }),
  ]);
  const resCount = ((countRows ?? []) as { month: string; artists: number; others: number }[])[0];
  const myRes = ((myResRows ?? []) as { song_id: string | null; song_title: string | null }[])[0];
  const startMonth = typeof startRaw === "string" ? startRaw.slice(0, 10) : "2027-01-01";
  // ?demo=1 (devlopman sèlman, ENABLE_DEV_PAGES=1): done egzanp pou wè paj la anvan konkou a kòmanse
  const demo = process.env.ENABLE_DEV_PAGES === "1" && searchParams.demo === "1";
  const started = demo || (month !== null && month >= startMonth);

  const prevMonth = month ? new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 2, 1)).toISOString().slice(0, 10) : null;
  const [{ data: rowsRaw }, { data: prevRaw }] = await Promise.all([
    started ? supabase.rpc("contest_leaderboard") : Promise.resolve({ data: [] }),
    started && prevMonth && prevMonth >= startMonth ? supabase.rpc("contest_leaderboard", { p_month: prevMonth }) : Promise.resolve({ data: [] }),
  ]);
  const demoRow = (i: number, name: string, title: string, total: number, verified = false): Row => ({
    entry_id: `00000000-0000-0000-0000-00000000000${i}`, artist_id: `00000000-0000-0000-0000-00000000010${i}`, artist_name: name,
    avatar_url: null, is_verified: verified, song_id: `00000000-0000-0000-0000-00000000020${i}`, song_title: title,
    total_usd: total, donations: 3, finalized: false, tier: null,
  });
  const rows = demo
    ? [demoRow(1, "Melodi Lakay", "Lanmou Lakay", 125, true), demoRow(2, "Ti Jo Rasin", "Dèyè Mòn", 65), demoRow(3, "Kenny Konpa", "Bèl Ti Chante", 20)]
    : ((rowsRaw ?? []) as Row[]);
  const prevWinners = ((prevRaw ?? []) as Row[]).filter((r) => Number(r.total_usd) >= 50);

  // Atis ki nan lyen an parèt an premye
  const focusId = searchParams.atis && /^[0-9a-f-]{36}$/i.test(searchParams.atis) ? searchParams.atis : null;
  const focus = focusId ? rows.find((r) => r.artist_id === focusId) : undefined;

  // Kouvèti chante yo
  const songIds = rows.map((r) => r.song_id).filter((id): id is string => !!id);
  const { data: songRows } = !demo && songIds.length
    ? await supabase.from("songs").select(SONG_SELECT).in("id", songIds).returns<SongRow[]>()
    : { data: [] as SongRow[] };
  const tracks = new Map((songRows ?? []).map((s) => [s.id, toTrack(supabase, s)]));
  const covers = new Map([...tracks].map(([id, tr]) => [id, tr.coverUrl]));
  const cards: { c: ContestCardData; rank: number }[] = rows.map((r, i) => ({
    rank: i + 1,
    c: {
      entryId: r.entry_id,
      artistId: r.artist_id,
      artistName: r.artist_name,
      verified: r.is_verified,
      songId: r.song_id,
      songTitle: r.song_title,
      coverUrl: demo ? "/logo.jpg" : r.song_id ? (covers.get(r.song_id) ?? null) : null,
      totalUsd: Number(r.total_usd),
    },
  }));
  // Atis ki nan lyen an parèt an premye
  if (focus) cards.sort((a, b) => (a.c.artistId === focus.artist_id ? -1 : b.c.artistId === focus.artist_id ? 1 : 0));
  // Tapping a cover plays that song, then the other contest songs in the page order
  const contestQueue = cards.map(({ c }) => (c.songId ? tracks.get(c.songId) : undefined)).filter((tr) => !!tr);
  const labels = {
    share: t("Pataje"),
    support: t("Sipòte"),
    comment: t("Kòmante"),
    unavailable: t("Chante a pa disponib kounye a"),
    shareTitle: t("Sipòte atis sa a nan Artist Contest UpMizik la"),
  };

  // Jou ki rete, lè Ayiti
  const todayHt = new Date().toLocaleDateString("en-CA", { timeZone: "America/Port-au-Prince" });
  const [ty, tm, td] = todayHt.split("-").map(Number);
  const daysToStart = Math.max(0, Math.round((Date.parse(`${startMonth}T00:00:00Z`) - Date.UTC(ty, tm - 1, td)) / 86400000));
  // Kronomèt: jiska fen mwa a (pandan konkou a) oswa jiska premye jou a (anvan)
  const fmtDay = (d: Date) => d.toLocaleDateString("fr-HT", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Port-au-Prince" });
  const timer = started && month
    ? (() => {
        const y = Number(month.slice(0, 4));
        const m = Number(month.slice(5, 7));
        const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
        const lastDay = new Date(Date.UTC(y, m, 0));
        return {
          until: haitiMidnight(next).toISOString(),
          periodDays: lastDay.getUTCDate(),
          label: t("Konkou mwa sa a fini nan"),
          endsText: t("Dènye jou: {date}, a minwi (lè Ayiti)", { date: lastDay.toLocaleDateString("fr-HT", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) }),
        };
      })()
    : !started
      ? {
          until: haitiMidnight(startMonth).toISOString(),
          periodDays: Math.max(1, daysToStart),
          label: t("Konkou a kòmanse nan"),
          endsText: t("Kòmansman: {date}, a minwi (lè Ayiti)", { date: fmtDay(haitiMidnight(startMonth)) }),
        }
      : null;
  const monthName = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-HT", { month: "long", year: "numeric" });

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <header>
        <h1>
          <Image
            src="/contest/artist-contest-logo.png"
            alt="Artist Contest"
            width={1400}
            height={566}
            priority
            className="mx-auto h-auto w-full max-w-md"
          />
        </h1>
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="text-zinc-400">
            {started && month
              ? monthName(month)
              : t("Ap kòmanse {date}", { date: new Date(`${startMonth}T12:00:00Z`).toLocaleDateString("fr-HT", { day: "numeric", month: "long", year: "numeric" }) })}
          </p>
          <ContestInviteButton startDate={started ? null : fmtDay(haitiMidnight(startMonth))} />
        </div>
        {timer && <ContestTimer {...timer} />}
        {/* Contest already running: no reservations, approved artists who are not in yet go to their dashboard */}
        {started && reserveMode === "artist" && user && !rows.some((r) => r.artist_id === user.id) && (
          <section aria-labelledby="antre" className="mt-4 flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 id="antre" className="font-semibold text-white">{t("Antre nan konkou mwa sa a")}</h2>
              <p className="mt-1 text-sm text-zinc-300">{t("Antre a gratis. Chwazi yon chante nan dashboard ou.")}</p>
            </div>
            <Link href="/dashboard#konkou" className="shrink-0 rounded-full bg-[#FFD700] px-5 py-2.5 text-center text-sm font-semibold text-zinc-950 hover:bg-[#ffe033]">
              {t("Antre kounye a")}
            </Link>
          </section>
        )}
        {!started && resCount && (
          <ContestReserve
            mode={reserveMode}
            monthLabel={new Date(`${resCount.month.slice(0, 10)}T12:00:00Z`).toLocaleDateString("fr-HT", { month: "long", year: "numeric" })}
            songs={((mySongs ?? []) as { id: string; title: string }[])}
            reserved={myRes ? { songId: myRes.song_title ? myRes.song_id : null, songTitle: myRes.song_title } : null}
            artistCount={Number(resCount.artists)}
          />
        )}
        {!isArtist && (
          <div
            className={`mt-4 flex flex-col gap-3 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between ${
              searchParams.envit === "atis" ? "border-[#FFD700]/60 bg-[#FFD700]/10" : "border-zinc-800 bg-zinc-900/40"
            }`}
          >
            <div>
              <p className="font-semibold text-white">{t("Atis, konkou sa a se pou ou")}</p>
              <p className="mt-1 text-sm text-zinc-300">
                {started
                  ? t("Kreye kont atis ou, epi antre nan konkou mwa sa a depi nan dashboard ou.")
                  : t("Kreye kont atis ou kounye a. Ekip la ap valide l, epi w ap pare pou premye jou konkou a.")}
              </p>
            </div>
            {user ? (
              <Link href="/vin-atis" className="shrink-0 rounded-full bg-[#FFD700] px-5 py-2.5 text-center text-sm font-semibold text-zinc-950 hover:bg-[#ffe033]">
                {t("Vin atis sou UpMizik")}
              </Link>
            ) : (
              <Link href="/enskri?wol=atis" className="shrink-0 rounded-full bg-[#FFD700] px-5 py-2.5 text-center text-sm font-semibold text-zinc-950 hover:bg-[#ffe033]">
                {t("Kreye kont atis mwen")}
              </Link>
            )}
          </div>
        )}
        <p className="mt-4 max-w-prose text-zinc-300">
          {t("Chak mwa, atis yo antre gratis ak yon chante, epi se fanatik yo ki sipòte yo ak don. Rive $50: chante a jwenn 2 jou Boost. Rive $100: 7 jou Boost, epi atis la kenbe 90 % sou don konkou li yo olye 85 %.")}
        </p>
      </header>

      {!started ? (
        <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
          <p className="text-lg font-semibold text-white">
            {t("Prepare w pou premye konkou a.")}
          </p>
          <p className="mt-2 text-sm text-zinc-400">{t("Ou se atis? Rezève plas ou anlè a: chante w ap antre otomatikman premye jou mwa a.")}</p>
          <Link href="/dashboard#konkou" className="mt-4 inline-block text-sm font-semibold text-citron-300 underline-offset-4 hover:underline">
            {t("Ale nan dashboard mwen")}
          </Link>
        </section>
      ) : (
        <section aria-labelledby="klasman" className="mt-10">
          <div className="flex items-baseline justify-between gap-3 border-b border-zinc-800 pb-3">
            <h2 id="klasman" className="text-lg font-bold text-white">
              {t("Klasman mwa a")}
            </h2>
            <span className="text-sm text-zinc-500">{t("{n} atis", { n: cards.length })}</span>
          </div>
          {cards.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-zinc-300">{t("Poko gen atis nan konkou mwa sa a.")}</p>
              <Link href="/dashboard#konkou" className="mt-3 inline-block text-sm font-semibold text-citron-300 underline-offset-4 hover:underline">
                {t("Ou se atis? Antre kounye a")}
              </Link>
            </div>
          ) : (
            <div className="mt-8 grid gap-x-10 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
              {cards.map(({ c, rank }) => (
                <ContestCard
                  key={c.entryId}
                  c={c}
                  rank={rank}
                  focus={c.artistId === focus?.artist_id}
                  labels={labels}
                  track={c.songId ? (tracks.get(c.songId) ?? null) : null}
                  queue={contestQueue}
                />
              ))}
            </div>
          )}
          <p className="mt-10 text-xs text-zinc-500">{t("Total yo konte don ki fin valide yo sèlman. Ba a: mak la nan mitan an se $50, bout la se $100.")}</p>
        </section>
      )}

      {prevWinners.length > 0 && prevMonth && (
        <section aria-labelledby="mwa-pase" className="mt-12">
          <h2 id="mwa-pase" className="border-b border-zinc-800 pb-3 text-lg font-bold text-white">
            {t("Atis ki rive objektif yo nan {month}", { month: monthName(prevMonth) })}
          </h2>
          <ul>
            {prevWinners.map((r) => (
              <li key={r.entry_id} className="flex items-center gap-3 border-b border-zinc-800/70 py-3">
                <Avatar row={r} size="h-10 w-10" />
                <Link href={`/atis/${r.artist_id}`} className="min-w-0 flex-1 truncate text-white hover:underline">
                  {r.artist_name}
                </Link>
                <span className="text-sm text-zinc-400 tabular-nums">{usd(r.total_usd)}</span>
                <span className={`text-xs font-semibold ${Number(r.total_usd) >= 100 ? "text-citron-300" : "text-zinc-300"}`}>
                  {Number(r.total_usd) >= 100 ? t("90 % + 7 jou Boost") : t("2 jou Boost")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
