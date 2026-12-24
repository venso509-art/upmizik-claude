import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { formatMicroUSD } from "@/lib/money";
import { FinalizeButton } from "./FinalizeButton";

export const metadata: Metadata = { title: "Admin: Artist Contest | UpMizik" };
export const dynamic = "force-dynamic";

type Entry = {
  id: string;
  month: string;
  artist_id: string;
  song_id: string | null;
  created_at: string;
  finalized_at: string | null;
  final_total_usd: number | null;
  final_donations: number | null;
  tier: number | null;
  bonus_micro: number | null;
  boost_until: string | null;
  artist: { display_name: string } | null;
  song: { title: string } | null;
};

const usd = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthName = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-HT", { month: "long", year: "numeric" });
const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("fr-HT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Port-au-Prince" });

// Admin: rezilta Artist Contest chak mwa (antre yo, kòb valide / ap tann, rekonpans yo)
export default async function AdminArtistContestPage(props: { searchParams: Promise<{ mwa?: string }> }) {
  const searchParams = await props.searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");
  if (!(await isAdmin(supabase, user.id))) redirect("/");

  const [{ data: curRaw }, { data: startRaw }, { data: monthRows }] = await Promise.all([
    supabase.rpc("contest_current_month"),
    supabase.rpc("contest_start_month"),
    supabase.from("artist_contest_entries").select("month").order("month", { ascending: false }).limit(500),
  ]);
  const current = typeof curRaw === "string" ? curRaw.slice(0, 10) : null;

  // Rezèvasyon pou pwochen konkou a (bouton "Rezève plas" / "Raple m")
  const { data: resRaw } = await supabase.rpc("admin_contest_reservations");
  const reservations = ((resRaw ?? []) as {
    month: string; user_id: string; display_name: string | null; role: string; status: string;
    song_id: string | null; song_title: string | null; created_at: string; result: string | null; fail_reason: string | null;
  }[]);
  const resArtists = reservations.filter((r) => r.role === "artist");
  const resOthers = reservations.length - resArtists.length;
  const start = typeof startRaw === "string" ? startRaw.slice(0, 10) : "2027-01-01";
  const months = Array.from(new Set([...(current ? [current] : []), ...((monthRows ?? []) as { month: string }[]).map((m) => m.month.slice(0, 10))])).sort().reverse();
  const month = searchParams.mwa && months.includes(searchParams.mwa) ? searchParams.mwa : (months[0] ?? current ?? start);

  const { data: entryRows } = await supabase
    .from("artist_contest_entries")
    .select(
      "id, month, artist_id, song_id, created_at, finalized_at, final_total_usd, final_donations, tier, bonus_micro, boost_until, artist:profiles!artist_contest_entries_artist_id_fkey(display_name), song:songs!artist_contest_entries_song_id_fkey(title)",
    )
    .eq("month", month)
    .returns<Entry[]>();
  const entries = entryRows ?? [];

  // Don konkou yo pou mwa a (admin wè yo tout)
  const { data: donationRows } = entries.length
    ? await supabase.from("donations").select("contest_entry_id, amount_usd, status").in("contest_entry_id", entries.map((e) => e.id))
    : { data: [] };
  const sums = new Map<string, { verified: number; pending: number; rejected: number; count: number }>();
  for (const d of (donationRows ?? []) as { contest_entry_id: string; amount_usd: number; status: string }[]) {
    const s = sums.get(d.contest_entry_id) ?? { verified: 0, pending: 0, rejected: 0, count: 0 };
    const a = Number(d.amount_usd);
    if (d.status === "verified") {
      s.verified += a;
      s.count += 1;
    } else if (d.status === "pending") s.pending += a;
    else s.rejected += a;
    sums.set(d.contest_entry_id, s);
  }
  const rows = entries
    .map((e) => ({ e, s: sums.get(e.id) ?? { verified: 0, pending: 0, rejected: 0, count: 0 } }))
    .sort((a, b) => (b.e.final_total_usd ?? b.s.verified) - (a.e.final_total_usd ?? a.s.verified));

  const totalVerified = rows.reduce((n, r) => n + r.s.verified, 0);
  const totalPending = rows.reduce((n, r) => n + r.s.pending, 0);
  const totalBonus = rows.reduce((n, r) => n + Number(r.e.bonus_micro ?? 0), 0);
  const isCurrent = month === current;
  const closed = rows.length > 0 && rows.every((r) => r.e.finalized_at);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <AdminTabs />

      <h1 className="text-3xl font-extrabold tracking-tight text-white">🏆 Artist Contest</h1>
      <p className="mt-1 text-zinc-400">
        Premye konkou a: {monthName(start)}. Chak mwa fèmen poukont li (chak èdtan, minit 20) kou pa gen don konkou &laquo; pending &raquo; ankò,
        oswa 7 jou apre fen mwa a. Valide don konkou yo nan{" "}
        <Link href="/admin/don" className="text-citron-300 underline-offset-4 hover:underline">
          Don
        </Link>{" "}
        (yo gen mak &laquo; Artist Contest &raquo;).
      </p>

      {/* Rezèvasyon yo */}
      <section aria-labelledby="rezevasyon" className="mt-8 rounded-xl border border-zinc-800 p-5">
        <h2 id="rezevasyon" className="text-lg font-bold text-white">Rezèvasyon</h2>
        <p className="mt-1 text-sm text-zinc-400">
          {resArtists.length} atis ({resArtists.filter((r) => r.song_id).length} ak yon chante) · {resOthers} lòt moun.
          Chante yo antre otomatikman a minwi premye jou mwa a; tout moun resevwa yon rapèl 24 è anvan.
        </p>
        {reservations.length > 0 && (
          <ul className="mt-4 divide-y divide-zinc-800 text-sm">
            {reservations.map((r) => (
              <li key={`${r.month}-${r.user_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <Link href={`/atis/${r.user_id}`} className="font-medium text-white hover:underline">{r.display_name ?? "?"}</Link>
                <span className="text-zinc-500">
                  {r.role === "artist" ? (r.status === "approved" ? "atis" : "atis poko valide") : "koutè"} · {monthName(r.month.slice(0, 10))}
                </span>
                <span className="text-zinc-300">{r.song_title ? `« ${r.song_title} »` : "rapèl sèlman"}</span>
                {r.result && (
                  <span className={r.result === "failed" ? "text-red-300" : "text-zinc-400"}>
                    {r.result === "entered" ? "antre" : r.result === "failed" ? `pa antre: ${r.fail_reason ?? ""}` : "notifye"}
                  </span>
                )}
                <span className="ml-auto text-xs text-zinc-500">{dateTime(r.created_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Chwazi mwa a */}
      <nav aria-label="Mwa yo" className="mt-6 flex flex-wrap gap-2">
        {months.map((m) => (
          <Link
            key={m}
            href={`/admin/artist-contest?mwa=${m}`}
            className={`rounded-lg px-3 py-1.5 text-sm ${m === month ? "bg-citron-400 font-semibold text-black" : "border border-zinc-800 text-zinc-300 hover:border-zinc-600"}`}
          >
            {monthName(m)}
          </Link>
        ))}
      </nav>

      {/* Rezime mwa a */}
      <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-zinc-800 bg-zinc-800 sm:grid-cols-4">
        {[
          ["Atis", String(rows.length)],
          ["Valide", usd(totalVerified)],
          ["Ap tann", usd(totalPending)],
          ["Bonis 5 % peye", formatMicroUSD(totalBonus)],
        ].map(([k, v]) => (
          <div key={k} className="bg-zinc-900 p-4">
            <p className="text-sm text-zinc-500">{k}</p>
            <p className="mt-1 text-xl font-bold text-white tabular-nums">{v}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-400">
          {isCurrent ? "Mwa sa a ap kontinye." : closed ? "Mwa sa a fèmen." : "Mwa sa a fini, li ap tann pou l fèmen."}
        </p>
        {!isCurrent && !closed && <FinalizeButton />}
      </div>

      {rows.length === 0 ? (
        <p className="mt-10 text-center text-zinc-500">Pa gen atis nan konkou mwa sa a.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-800">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="bg-zinc-900 text-zinc-400">
              <tr>
                <th className="px-4 py-3 font-medium">#</th>
                <th className="px-4 py-3 font-medium">Atis</th>
                <th className="px-4 py-3 font-medium">Chante</th>
                <th className="px-4 py-3 text-right font-medium">Valide</th>
                <th className="px-4 py-3 text-right font-medium">Ap tann</th>
                <th className="px-4 py-3 text-right font-medium">Don</th>
                <th className="px-4 py-3 font-medium">Rekonpans</th>
                <th className="px-4 py-3 font-medium">Antre</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800">
              {rows.map(({ e, s }, i) => {
                const total = e.final_total_usd ?? s.verified;
                const tier = e.tier ?? (total >= 100 ? 2 : total >= 50 ? 1 : 0);
                return (
                  <tr key={e.id} className="text-zinc-200">
                    <td className="px-4 py-3 text-zinc-500 tabular-nums">{i + 1}</td>
                    <td className="px-4 py-3">
                      <Link href={`/atis/${e.artist_id}`} className="font-medium text-white hover:underline">
                        {e.artist?.display_name ?? "—"}
                      </Link>
                    </td>
                    <td className="max-w-[14rem] truncate px-4 py-3">
                      {e.song_id ? (
                        <Link href={`/chante/${e.song_id}`} className="hover:underline">
                          {e.song?.title ?? "—"}
                        </Link>
                      ) : (
                        <span className="text-zinc-500">Chante efase</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{usd(total)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-zinc-400">{s.pending ? usd(s.pending) : "—"}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{e.final_donations ?? s.count}</td>
                    <td className="px-4 py-3">
                      {tier === 2 ? (
                        <span className="text-citron-300">
                          90 % + 7 jou Boost{e.bonus_micro ? ` (bonis ${formatMicroUSD(e.bonus_micro)})` : ""}
                        </span>
                      ) : tier === 1 ? (
                        <span>2 jou Boost</span>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                      <span className="block text-xs text-zinc-500">
                        {e.finalized_at ? `Fèmen ${dateTime(e.finalized_at)}` : isCurrent ? "Ap kontinye" : "Ap tann pou l fèmen"}
                        {e.boost_until ? ` · Boost jiska ${dateTime(e.boost_until)}` : ""}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-500">{dateTime(e.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
