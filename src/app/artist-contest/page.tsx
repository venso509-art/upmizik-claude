import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { DonateButton } from "@/components/donate/DonateButton";
import { VerifiedCorner } from "@/components/VerifiedCorner";
import { getT } from "@/lib/i18n/server";

// ===== Artist Contest: paj piblik la (klasman mwa a + bouton "Sipòte") =====
// ?atis=<id>: lyen atis la pataje a. Atis sa a parèt an premye epi fenèt sipò a louvri touswit.

export const dynamic = "force-dynamic";

export function generateMetadata(): Metadata {
  const t = getT();
  return {
    title: "Artist Contest | UpMizik",
    description: t("Chak mwa, atis ayisyen yo antre ak yon chante epi fanatik yo sipòte yo. Rive $50 oswa $100 pou yo jwenn plis lajan ak plis vizibilite sou UpMizik."),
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

// Ba $0 → $100 ak mak $50 la
function Bar({ total }: { total: number }) {
  return (
    <span className="relative block h-1.5 rounded-full bg-zinc-800" aria-hidden>
      <span className="block h-full rounded-full bg-citron-400" style={{ width: `${Math.min(100, total)}%` }} />
      <span className="absolute left-1/2 top-1/2 h-3 w-0.5 -translate-y-1/2 rounded bg-zinc-600" />
    </span>
  );
}

export default async function ArtistContestPage({ searchParams }: { searchParams: { atis?: string; demo?: string } }) {
  const t = getT();
  const supabase = createClient();
  const [{ data: monthRaw }, { data: startRaw }] = await Promise.all([
    supabase.rpc("contest_current_month"),
    supabase.rpc("contest_start_month"),
  ]);
  const month = typeof monthRaw === "string" ? monthRaw.slice(0, 10) : null;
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

  // Jou ki rete, lè Ayiti
  const todayHt = new Date().toLocaleDateString("en-CA", { timeZone: "America/Port-au-Prince" });
  const [ty, tm, td] = todayHt.split("-").map(Number);
  const daysLeft = new Date(Date.UTC(ty, tm, 0)).getUTCDate() - td + 1;
  const daysToStart = Math.max(0, Math.round((Date.parse(`${startMonth}T00:00:00Z`) - Date.UTC(ty, tm - 1, td)) / 86400000));
  const monthName = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-HT", { month: "long", year: "numeric" });

  const support = (r: Row, open = false) => (
    <DonateButton
      artistId={r.artist_id}
      artistName={r.artist_name}
      songId={r.song_id}
      songTitle={r.song_title}
      contestEntryId={r.entry_id}
      defaultOpen={open}
      label={t("Sipòte")}
      className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-citron-400 px-4 py-2 text-sm font-semibold text-black transition-colors hover:bg-citron-300"
    />
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">Artist Contest</h1>
        <p className="mt-2 text-zinc-400">
          {started
            ? daysLeft === 1
              ? t("{month}: dènye jou a jodi a", { month: monthName(month!) })
              : t("{month}: {n} jou ki rete", { month: monthName(month!), n: daysLeft })
            : t("Ap kòmanse {date}", { date: new Date(`${startMonth}T12:00:00Z`).toLocaleDateString("fr-HT", { day: "numeric", month: "long", year: "numeric" }) })}
        </p>
        <p className="mt-4 max-w-prose text-zinc-300">
          {t("Chak mwa, atis yo antre ak yon chante epi fanatik yo sipòte yo. Lè yon atis rive $50, chante l la jwenn 2 jou Boost. Lè l rive $100, li jwenn 90 % sou tout lajan konkou a ak 7 jou Boost.")}
        </p>
      </header>

      {/* Atis ki nan lyen an */}
      {focus && (
        <section aria-label={focus.artist_name} className="mt-8 rounded-2xl border border-citron-400/50 bg-zinc-900 p-5">
          <div className="flex items-center gap-4">
            <Avatar row={focus} size="h-16 w-16" />
            <div className="min-w-0 flex-1">
              <Link href={`/atis/${focus.artist_id}`} className="block truncate text-lg font-bold text-white hover:underline">
                {focus.artist_name}
              </Link>
              {focus.song_id && (
                <Link href={`/chante/${focus.song_id}`} className="block truncate text-sm text-zinc-400 hover:text-white">
                  {focus.song_title}
                </Link>
              )}
            </div>
            {focus.song_id && support(focus, true)}
          </div>
          <p className="mt-4 text-2xl font-bold text-white tabular-nums">
            {usd(focus.total_usd)} <span className="text-base font-normal text-zinc-500">/ $100</span>
          </p>
          <div className="mt-2">
            <Bar total={Number(focus.total_usd)} />
          </div>
        </section>
      )}

      {!started ? (
        <section className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6">
          <p className="text-lg font-semibold text-white">
            {daysToStart === 1 ? t("Premye konkou a kòmanse demen.") : t("Premye konkou a kòmanse nan {n} jou.", { n: daysToStart })}
          </p>
          <p className="mt-2 text-sm text-zinc-400">{t("Ou se atis? Antre nan konkou a depi nan dashboard ou, premye jou mwa a.")}</p>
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
            <span className="text-sm text-zinc-500">{t("{n} atis", { n: rows.length })}</span>
          </div>
          {rows.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-zinc-300">{t("Poko gen atis nan konkou mwa sa a.")}</p>
              <Link href="/dashboard#konkou" className="mt-3 inline-block text-sm font-semibold text-citron-300 underline-offset-4 hover:underline">
                {t("Ou se atis? Antre kounye a")}
              </Link>
            </div>
          ) : (
            <ol>
              {rows.map((r, i) => (
                <li key={r.entry_id} className="flex items-center gap-3 border-b border-zinc-800/70 py-4 sm:gap-4">
                  <span className="w-6 shrink-0 text-right text-sm font-semibold text-zinc-500 tabular-nums">{i + 1}</span>
                  <Avatar row={r} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <Link href={`/atis/${r.artist_id}`} className="truncate font-semibold text-white hover:underline">
                        {r.artist_name}
                      </Link>
                      <span className="shrink-0 font-semibold text-white tabular-nums">{usd(r.total_usd)}</span>
                    </div>
                    {r.song_id ? (
                      <Link href={`/chante/${r.song_id}`} className="block truncate text-sm text-zinc-500 hover:text-zinc-300">
                        {r.song_title}
                      </Link>
                    ) : (
                      <span className="block text-sm text-zinc-600">{t("Chante a pa disponib kounye a")}</span>
                    )}
                    <div className="mt-2">
                      <Bar total={Number(r.total_usd)} />
                    </div>
                  </div>
                  {r.song_id && support(r)}
                </li>
              ))}
            </ol>
          )}
          <p className="mt-4 text-xs text-zinc-500">{t("Total yo konte don ki fin valide yo sèlman. Ba a: mak la nan mitan an se $50, bout la se $100.")}</p>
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
