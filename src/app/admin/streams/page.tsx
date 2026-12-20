import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { formatMicroUSD } from "@/lib/money";
import { ConfirmCloseButton } from "@/components/admin/ConfirmCloseButton";

export const metadata: Metadata = { title: "Admin: Streams | UpMizik" };
export const dynamic = "force-dynamic";

// Read-only view of valid streams and the money they represent (estimate, before month close).
// Approvals, budget editing and payouts come in later phases.

type Counts = { valid: number; under_review: number; unpaid_plan: number; rejected: number; owed_micro: number | string };
type Overview = {
  today: Counts;
  month: Counts & { review_micro: number | string; artists: number; listeners: number };
  plays_today: { plays: number; plays_30s: number };
  settings: { rate_micro: number | string; budget_micro: number | string; per_day: number; min_seconds: number };
  daily: { day: string; valid: number; review: number; owed_micro: number | string }[];
  top_artists: { artist_id: string; name: string; valid: number; owed_micro: number | string }[];
};
type CloseFigures = {
  month: string;
  status: "draft" | "confirmed" | "none";
  confirmed_at: string | null;
  confirmed_by: string | null;
  budget_micro: number | null;
  owed_micro: number;
  factor: number;
  streams: number;
  artists_net_micro: number;
  collaborators_net_micro: number;
  artists: { artist_id: string; name: string | null; streams: number; gross_micro: number; net_micro: number }[];
};
type Closes = { can_confirm: boolean; previous_month: string; closes: CloseFigures[] };

// A draft is late after the 5th of the month that follows it (Haiti time)
function isLate(month: string) {
  const [y, m] = month.split("-").map(Number);
  const deadline = Date.UTC(y, m, 6, 5); // 6th 00:00 in Haiti ~ 05:00 UTC
  return Date.now() >= deadline;
}

type Flagged = {
  id: string;
  validated_at: string;
  song_title: string;
  artist_name: string;
  listener_name: string;
  flags: string[];
};

const FLAG_LABEL: Record<string, string> = {
  listener_volume: "Twòp streams jodi a (40+)",
  shared_ip: "Plizyè kont sou menm IP",
  burst: "Rafal sou menm aparèy",
  loop: "Kòmanse/kanpe plizyè fwa",
  bot_timing: "Ritm robo",
  song_spike: "Chante a monte twò vit",
};

const fmtInt = (n: number) => Number(n ?? 0).toLocaleString("fr-HT");
const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("fr-HT", { timeZone: "America/Port-au-Prince", ...opts });

function Tile({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent?: boolean }) {
  return (
    <div className={`rounded-2xl border p-5 ${accent ? "border-citron-400/30 bg-citron-400/5" : "border-zinc-800 bg-zinc-900/60"}`}>
      <p className="text-sm text-zinc-400">{label}</p>
      <p className={`mt-2 text-3xl font-extrabold tabular-nums ${accent ? "text-citron-300" : "text-white"}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}

function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
      <h2 className="text-lg font-bold text-white">{title}</h2>
      {subtitle && <p className="mt-0.5 text-sm text-zinc-500">{subtitle}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export default async function AdminStreamsPage() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");
  if (!(await isAdmin(supabase, user.id))) redirect("/");

  const [overviewRes, flaggedRes] = await Promise.all([
    supabase.rpc("admin_stream_overview", { p_days: 30 }),
    supabase.rpc("admin_streams_under_review", { p_limit: 100 }),
  ]);
  const closesRes = await supabase.rpc("admin_stream_closes", { p_limit: 12 });
  const closes = (closesRes.data ?? null) as Closes | null;

  if (overviewRes.error) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <AdminTabs />
        <p className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">
          {overviewRes.error.message.includes("admin_stream_overview")
            ? "Fonksyon an poko pare (migration 028)."
            : `Done yo pa chaje: ${overviewRes.error.message}`}
        </p>
      </div>
    );
  }

  const o = overviewRes.data as Overview;
  const flagged = (flaggedRes.data ?? []) as Flagged[];
  const budget = BigInt(o.settings.budget_micro ?? 0);
  const owedMonth = BigInt(o.month.owed_micro ?? 0);
  // Percent of budget used, computed in integers (no float money math)
  const budgetPct = budget > BigInt(0) ? Number((owedMonth * BigInt(100)) / budget) : null;
  const maxValid = Math.max(1, ...o.daily.map((d) => Number(d.valid) + Number(d.review)));
  const reached = o.plays_today.plays > 0 ? Math.round((o.plays_today.plays_30s / o.plays_today.plays) * 100) : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <AdminTabs />

      <h1 className="text-3xl font-extrabold tracking-tight text-white">Streams ak lajan</h1>
      <p className="mt-1 text-zinc-400">
        Streams valid yo (30 s+, kont konekte, maks {o.settings.per_day} pa moun pa chante pa jou) ak sa yo ta koute UpMizik.
        Se yon <span className="text-zinc-200">estimasyon</span>: pa gen lajan ki bouje isit la.
      </p>

      <section className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Streams valid jodi a" value={fmtInt(o.today.valid)} hint={formatMicroUSD(o.today.owed_micro)} />
        <Tile
          label="Streams valid mwa sa a"
          value={fmtInt(o.month.valid)}
          hint={`${fmtInt(o.month.artists)} atis · ${fmtInt(o.month.listeners)} koutè`}
        />
        <Tile
          label="Lajan estime mwa sa a"
          value={formatMicroUSD(o.month.owed_micro)}
          hint={`Pri: ${formatMicroUSD(o.settings.rate_micro)} pa stream`}
          accent
        />
        <Tile
          label="Bidjè mwa a"
          value={budget > BigInt(0) ? formatMicroUSD(o.settings.budget_micro) : "Poko defini"}
          hint={budgetPct === null ? "N ap defini l nan faz 2" : `${budgetPct}% itilize`}
        />
      </section>

      {budgetPct !== null && budgetPct >= 100 && (
        <p className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          Alèt: lajan estime a depase bidjè mwa a ({budgetPct}%). Nan fèmen mwa a, chak atis ap resevwa yon pati selon streams li.
        </p>
      )}

      <section className="mt-4 grid gap-4 sm:grid-cols-3">
        <Tile label="An revizyon (mwa a)" value={fmtInt(o.month.under_review)} hint={`${formatMicroUSD(o.month.review_micro)} bloke`} />
        <Tile label="Plan atis la fini (mwa a)" value={fmtInt(o.month.unpaid_plan)} hint="Konte, men pa peye" />
        <Tile
          label="Ekout jodi a"
          value={fmtInt(o.plays_today.plays)}
          hint={reached === null ? "Poko gen ekout" : `${reached}% rive ${o.settings.min_seconds} s`}
        />
      </section>

      <div className="mt-6 space-y-6">
        <Panel title="Streams valid chak jou" subtitle="30 dènye jou yo. Pase sourit la sou yon jou pou w wè detay.">
          {o.daily.every((d) => Number(d.valid) + Number(d.review) === 0) ? (
            <p className="py-8 text-center text-sm text-zinc-500">Poko gen streams valid. Yo kòmanse konte depi faz 1 an sou sit la.</p>
          ) : (
            <div className="flex h-48 items-end gap-[2px]" role="img" aria-label="Graf streams valid chak jou">
              {o.daily.map((d) => {
                const total = Number(d.valid) + Number(d.review);
                return (
                  <div key={d.day} className="group relative flex h-full flex-1 items-end">
                    <div
                      className="w-full rounded-t-[4px] bg-citron-400/80 transition group-hover:bg-citron-300"
                      style={{ height: `${Math.max(total > 0 ? 2 : 0, (total / maxValid) * 100)}%` }}
                    />
                    <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden w-max -translate-x-1/2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs shadow-xl group-hover:block">
                      <p className="font-semibold text-white">{dayLabel(d.day, { weekday: "short", day: "numeric", month: "short" })}</p>
                      <p className="text-zinc-300">{fmtInt(Number(d.valid))} valid · {formatMicroUSD(d.owed_micro)}</p>
                      {Number(d.review) > 0 && <p className="text-zinc-400">{fmtInt(Number(d.review))} an revizyon</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-2 flex justify-between text-[11px] text-zinc-500">
            <span>{o.daily[0] && dayLabel(o.daily[0].day, { day: "numeric", month: "short" })}</span>
            <span>Jodi a</span>
          </div>
        </Panel>

        <Panel title="Top atis mwa sa a" subtitle="Dapre streams valid. Lajan an se avan pataj featuring ak kolaboratè.">
          {o.top_artists.length === 0 ? (
            <p className="py-4 text-center text-sm text-zinc-500">Poko gen atis ki gen streams valid mwa sa a.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-zinc-500">
                <tr className="border-b border-zinc-800">
                  <th className="py-2 pr-3 font-medium">#</th>
                  <th className="py-2 pr-3 font-medium">Atis</th>
                  <th className="py-2 pr-3 text-right font-medium">Streams valid</th>
                  <th className="py-2 text-right font-medium">Lajan estime</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {o.top_artists.map((a, i) => (
                  <tr key={a.artist_id}>
                    <td className="py-2.5 pr-3 text-zinc-500 tabular-nums">{i + 1}</td>
                    <td className="py-2.5 pr-3 font-semibold text-white">{a.name}</td>
                    <td className="py-2.5 pr-3 text-right tabular-nums text-zinc-300">{fmtInt(Number(a.valid))}</td>
                    <td className="py-2.5 text-right tabular-nums text-citron-300">{formatMicroUSD(a.owed_micro)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel
          title="Fèmen mwa yo"
          subtitle="Chak 1ye nan mwa a (6è maten), sistèm nan prepare kalkil mwa ki sot pase a. Finance admin nan konfime l anvan 5 an. Toutotan li pa konfime, lajan streams mwa a rete bloke pou atis yo."
        >
          {!closes ? (
            <p className="py-4 text-center text-sm text-zinc-500">
              {closesRes.error?.message.includes("admin_stream_closes") ? "Fonksyon an poko pare (migration 031)." : `Done yo pa chaje: ${closesRes.error?.message ?? ""}`}
            </p>
          ) : closes.closes.length === 0 ? (
            <p className="py-4 text-center text-sm text-zinc-500">
              Poko gen mwa pou fèmen. Premye kalkil la ap parèt 1ye mwa pwochen an, si gen lajan streams.
            </p>
          ) : (
            <div className="space-y-4">
              {closes.closes.map((c) => {
                const label = dayLabel(c.month, { month: "long", year: "numeric" });
                const factorPct = Math.round(Number(c.factor) * 1000) / 10;
                const late = c.status === "draft" && isLate(c.month);
                const summary = `${fmtInt(c.streams)} streams · dwe ${formatMicroUSD(c.owed_micro)} · bidjè ${formatMicroUSD(c.budget_micro ?? 0)} · faktè ${factorPct}% · atis ${formatMicroUSD(c.artists_net_micro)} · kolaboratè ${formatMicroUSD(c.collaborators_net_micro)}`;
                return (
                  <div key={c.month} className={`rounded-xl border p-4 ${late ? "border-red-500/50 bg-red-500/5" : "border-zinc-800"}`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-bold capitalize text-white">{label}</p>
                        <p className="mt-0.5 text-xs">
                          {c.status === "confirmed" ? (
                            <span className="text-emerald-300">
                              Konfime{c.confirmed_at && ` ${new Date(c.confirmed_at).toLocaleDateString("fr-HT", { day: "numeric", month: "short", timeZone: "America/Port-au-Prince" })}`}
                              {c.confirmed_by && ` pa ${c.confirmed_by}`}
                            </span>
                          ) : late ? (
                            <span className="text-red-300">An reta: lajan atis yo bloke toutotan mwa a pa konfime</span>
                          ) : (
                            <span className="text-amber-300">Ap tann konfimasyon (chif yo kalkile an dirèk)</span>
                          )}
                        </p>
                      </div>
                      {c.status === "draft" && closes.can_confirm && <ConfirmCloseButton month={c.month} label={label} summary={summary} />}
                    </div>
                    <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
                      <div><dt className="text-xs text-zinc-500">Streams</dt><dd className="tabular-nums text-white">{fmtInt(c.streams)}</dd></div>
                      <div><dt className="text-xs text-zinc-500">Dwe (to plen)</dt><dd className="tabular-nums text-white">{formatMicroUSD(c.owed_micro)}</dd></div>
                      <div><dt className="text-xs text-zinc-500">Bidjè</dt><dd className="tabular-nums text-white">{formatMicroUSD(c.budget_micro ?? 0)}</dd></div>
                      <div><dt className="text-xs text-zinc-500">Faktè</dt><dd className={`tabular-nums ${factorPct < 100 ? "text-amber-300" : "text-white"}`}>{factorPct}%</dd></div>
                      <div><dt className="text-xs text-zinc-500">Pou atis yo</dt><dd className="tabular-nums text-citron-300">{formatMicroUSD(c.artists_net_micro)}</dd></div>
                      <div><dt className="text-xs text-zinc-500">Pou kolaboratè yo</dt><dd className="tabular-nums text-white">{formatMicroUSD(c.collaborators_net_micro)}</dd></div>
                    </dl>
                    {c.artists.length > 0 && (
                      <details className="mt-3">
                        <summary className="cursor-pointer text-xs text-zinc-400 hover:text-zinc-200">Detay pa atis ({c.artists.length})</summary>
                        <table className="mt-2 w-full text-left text-sm">
                          <thead className="text-xs uppercase tracking-wider text-zinc-500">
                            <tr className="border-b border-zinc-800">
                              <th className="py-1.5 pr-3 font-medium">Atis</th>
                              <th className="py-1.5 pr-3 text-right font-medium">Streams</th>
                              <th className="py-1.5 pr-3 text-right font-medium">To plen</th>
                              <th className="py-1.5 text-right font-medium">Apre faktè</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800/70">
                            {c.artists.map((a) => (
                              <tr key={a.artist_id}>
                                <td className="py-1.5 pr-3 text-white">{a.name ?? "Kont efase"}</td>
                                <td className="py-1.5 pr-3 text-right tabular-nums text-zinc-300">{fmtInt(a.streams)}</td>
                                <td className="py-1.5 pr-3 text-right tabular-nums text-zinc-300">{formatMicroUSD(a.gross_micro)}</td>
                                <td className="py-1.5 text-right tabular-nums text-citron-300">{formatMicroUSD(a.net_micro)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </details>
                    )}
                  </div>
                );
              })}
              {!closes.can_confirm && (
                <p className="text-xs text-zinc-500">Ou ka wè kalkil yo, men se sèlman finance admin nan (ak 2FA) ki ka konfime yon mwa.</p>
              )}
            </div>
          )}
        </Panel>

        <Panel
          title="Streams an revizyon"
          subtitle="Streams sistèm nan jwenn sispèk. Yo pa touche lajan toutotan yon admin pa valide yo (bouton yo ap vini nan faz 5)."
        >
          {flagged.length === 0 ? (
            <p className="py-4 text-center text-sm text-zinc-500">Pa gen stream an revizyon.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-zinc-500">
                  <tr className="border-b border-zinc-800">
                    <th className="py-2 pr-3 font-medium">Lè</th>
                    <th className="py-2 pr-3 font-medium">Chante</th>
                    <th className="py-2 pr-3 font-medium">Koutè</th>
                    <th className="py-2 font-medium">Rezon</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {flagged.map((f) => (
                    <tr key={f.id}>
                      <td className="whitespace-nowrap py-2.5 pr-3 text-zinc-400">
                        {new Date(f.validated_at).toLocaleString("fr-HT", { dateStyle: "short", timeStyle: "short", timeZone: "America/Port-au-Prince" })}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span className="block font-semibold text-white">{f.song_title}</span>
                        <span className="text-xs text-zinc-500">{f.artist_name}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-zinc-300">{f.listener_name}</td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {f.flags.map((fl) => (
                            <span key={fl} className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-200 ring-1 ring-amber-500/30">
                              {FLAG_LABEL[fl] ?? fl}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
