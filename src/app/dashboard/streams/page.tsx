import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DashboardTabs } from "@/components/dashboard/DashboardTabs";
import { AutoRefresh } from "@/components/dashboard/AutoRefresh";
import { formatMicroUSD } from "@/lib/money";
import { WithdrawForm } from "@/components/finance/WithdrawForm";
import { getLang, getT } from "@/lib/i18n/server";
import { locale, tk } from "@/lib/i18n/core";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t("Streams ak lajan")} | UpMizik` };
}

type Balance = {
  lifetime_micro: number;
  this_month_micro: number;
  streams_month_micro: number;
  streams_pending_close_micro: number;
  pending_withdrawal_micro: number;
  paid_out_micro: number;
  available_micro: number;
};

type Track = {
  song_id: string;
  title: string;
  cover_path: string | null;
  owner: boolean;
  my_pct: number;
  plays: number;
  reached: number;
  listeners: number;
  valid: number;
  valid_all: number;
  under_review: number;
  month_micro: number;
  all_micro: number;
  daily: number[] | null;
};

type HistoryRow = {
  month: string;
  valid: number;
  streams_micro: number;
  other_micro: number;
  opening_micro: number;
  payouts: { at: string; micro: number; htg: number | null; htg_per_usd: number | null; method: string | null }[];
};

type Dashboard = {
  days: number;
  balance: Balance | null;
  settings: { min_withdrawal_micro: number; payouts_paused: boolean; rate_micro: number; min_seconds: number; per_day: number };
  eligible_from: string | null;
  month_streams_micro: number;
  month_valid: number;
  totals: { plays: number; reached: number; valid: number; under_review: number; listeners: number };
  daily: { day: string; valid: number; plays: number }[];
  tracks: Track[];
  history: HistoryRow[];
};

type WithdrawalStatus = "pending" | "approved" | "paid" | "rejected" | "failed";
type WithdrawalRow = {
  id: string;
  amount_micro: number;
  method: "moncash" | "natcash";
  status: WithdrawalStatus;
  htg_per_usd: number | null;
  amount_htg: number | null;
  reference: string | null;
  admin_note: string | null;
  requested_at: string;
  closed_at: string | null;
};

const WITHDRAWAL_LABEL: Record<WithdrawalStatus, string> = {
  pending: tk("Ap tann"),
  approved: tk("Apwouve, ap peye"),
  paid: tk("Peye"),
  rejected: tk("Rejte"),
  failed: tk("Pa pase"),
};
const WITHDRAWAL_STYLE: Record<WithdrawalStatus, string> = {
  pending: "text-amber-200 ring-amber-500/40",
  approved: "text-sky-200 ring-sky-500/40",
  paid: "text-emerald-200 ring-emerald-500/40",
  rejected: "text-red-200 ring-red-500/40",
  failed: "text-red-200 ring-red-500/40",
};

const EMPTY_BALANCE: Balance = {
  lifetime_micro: 0,
  this_month_micro: 0,
  streams_month_micro: 0,
  streams_pending_close_micro: 0,
  pending_withdrawal_micro: 0,
  paid_out_micro: 0,
  available_micro: 0,
};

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

// Tiny bar chart of valid streams per day for one track
function Spark({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex h-8 w-28 items-end gap-px" aria-hidden>
      {values.map((v, i) => (
        <div key={i} className="flex-1 rounded-t-[1px] bg-citron-400/70" style={{ height: `${v > 0 ? Math.max(8, (v / max) * 100) : 2}%`, opacity: v > 0 ? 1 : 0.25 }} />
      ))}
    </div>
  );
}

export default async function ArtistStreamsPage() {
  const t = await getT();
  const lang = await getLang();
  const loc = locale(lang);
  const fmtInt = (n: number) => Number(n ?? 0).toLocaleString(loc);
  const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString(loc, { timeZone: "UTC", ...opts });

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");

  const { data: profile } = await supabase.from("profiles").select("role, status").eq("id", user.id).single();
  if (profile?.role !== "artist" || profile.status !== "approved") redirect("/dashboard");

  const [{ data, error }, privRes, withdrawalsRes] = await Promise.all([
    supabase.rpc("my_stream_dashboard", { p_days: 30 }),
    supabase.rpc("my_private_info"),
    supabase
      .from("withdrawals")
      .select("id, amount_micro, method, status, htg_per_usd, amount_htg, reference, admin_note, requested_at, closed_at")
      .eq("artist_id", user.id)
      .order("requested_at", { ascending: false })
      .limit(10)
      .returns<WithdrawalRow[]>(),
  ]);
  if (error || !data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <DashboardTabs />
        <p className="rounded-2xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-300">
          {t("Nou pa rive chaje chif yo kounye a. Eseye ankò nan yon ti moman.")}
        </p>
      </div>
    );
  }

  const d = data as Dashboard;
  const b = d.balance ?? EMPTY_BALANCE;
  const min = Number(d.settings.min_withdrawal_micro);
  const available = Number(b.available_micro);
  const progress = Math.max(0, Math.min(100, (available / min) * 100));
  const eligibleFrom = d.eligible_from ? new Date(d.eligible_from) : null;
  const tooEarly = !eligibleFrom || eligibleFrom.getTime() > Date.now();
  const priv = ((privRes.data as { phone: string | null; has_pin: boolean }[] | null) ?? [])[0];
  const hasPin = Boolean(priv?.has_pin);
  const withdrawals = withdrawalsRes.data ?? [];
  const openWithdrawal = withdrawals.find((w) => w.status === "pending" || w.status === "approved");
  const canWithdraw = !d.settings.payouts_paused && !tooEarly && available >= min && hasPin && !openWithdrawal;
  // Same amount artist_balance_usd holds back: this month's credits + closed-month streams not yet confirmed
  const held =
    Number(b.this_month_micro) + Math.max(0, Number(b.streams_pending_close_micro) - Number(b.streams_month_micro));
  const reachedPct = d.totals.plays > 0 ? Math.round((d.totals.reached / d.totals.plays) * 100) : 0;
  const chartMax = Math.max(1, ...d.daily.map((x) => Number(x.valid)));
  const ratePer1000 = formatMicroUSD(Number(d.settings.rate_micro) * 1000);

  let withdrawNote: string;
  if (d.settings.payouts_paused) withdrawNote = t("Retrè yo sispann pou kounye a. N ap retounen talè.");
  else if (tooEarly)
    withdrawNote = eligibleFrom
      ? t("Premye retrè ou posib apati {date}.", { date: eligibleFrom.toLocaleDateString(loc, { day: "numeric", month: "long", year: "numeric" }) })
      : t("Kont ou dwe apwouve anvan ou ka retire lajan.");
  else if (available < min) withdrawNote = t("Rete {x} pou w ka mande yon retrè.", { x: formatMicroUSD(min - available) });
  else if (openWithdrawal) withdrawNote = t("Ou gen yon retrè k ap tann. Ou ka mande yon lòt lè li fini.");
  else if (!hasPin) withdrawNote = t("Kreye PIN retrè ou sou paj Revni & Finans anvan.");
  else withdrawNote = t("Ou ka mande yon retrè kounye a.");

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <AutoRefresh seconds={60} />
      <DashboardTabs />

      <h1 className="text-3xl font-extrabold tracking-tight text-white">{t("Streams ak lajan")}</h1>
      <p className="mt-1 text-zinc-400">
        {t("Chak stream valid rapòte ou lajan. Paj la mete l ajou chak minit.")}
      </p>

      {/* Balance + progress to the minimum withdrawal */}
      <section className="mt-8 rounded-2xl border border-citron-400/30 bg-citron-400/5 p-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="text-sm text-zinc-400">{t("Disponib pou retire")}</p>
            <p className="mt-1 text-4xl font-extrabold tabular-nums text-citron-300">{formatMicroUSD(available)}</p>
          </div>
          {!canWithdraw && !hasPin && !d.settings.payouts_paused && !tooEarly && available >= min ? (
            <Link href="/dashboard/finans" className="rounded-xl border border-citron-400/60 px-5 py-3 text-sm font-bold text-citron-300 transition hover:bg-citron-400/10">
              {t("Kreye PIN retrè a")}
            </Link>
          ) : canWithdraw ? (
            <a href="#retre" className="rounded-xl bg-citron-400 px-5 py-3 text-sm font-bold text-zinc-950 transition hover:bg-citron-300">
              {t("Mande yon retrè")}
            </a>
          ) : (
            <span aria-disabled className="cursor-not-allowed rounded-xl border border-zinc-700 px-5 py-3 text-sm font-bold text-zinc-500">
              {t("Mande yon retrè")}
            </span>
          )}
        </div>
        <div className="mt-5">
          <div className="h-2.5 overflow-hidden rounded-full bg-zinc-800" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}>
            <div className="h-full rounded-full bg-citron-400 transition-all" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-zinc-400">
            <span>{withdrawNote}</span>
            <span className="tabular-nums">
              {formatMicroUSD(Math.min(available, min))} / {formatMicroUSD(min)}
            </span>
          </div>
        </div>
        <dl className="mt-5 grid gap-3 border-t border-zinc-800 pt-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-zinc-500">{t("An atant (mwa sa a ak streams poko konfime)")}</dt>
            <dd className="font-semibold tabular-nums text-white">{formatMicroUSD(held)}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">{t("Retrè k ap tann")}</dt>
            <dd className="font-semibold tabular-nums text-white">{formatMicroUSD(b.pending_withdrawal_micro)}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">{t("Deja peye ba ou")}</dt>
            <dd className="font-semibold tabular-nums text-white">{formatMicroUSD(b.paid_out_micro)}</dd>
          </div>
        </dl>
      </section>

      {canWithdraw && (
        <section id="retre" className="mt-4 scroll-mt-24 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
          <h2 className="text-lg font-bold text-white">{t("Mande yon retrè")}</h2>
          <div className="mt-5 max-w-md">
            <WithdrawForm availableMicro={available} minMicro={min} defaultPhone={priv?.phone} />
          </div>
        </section>
      )}

      {withdrawals.length > 0 && (
        <section className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-6">
          <h2 className="text-lg font-bold text-white">{t("Retrè mwen yo")}</h2>
          <ul className="mt-4 divide-y divide-zinc-800/70 text-sm">
            {withdrawals.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="text-zinc-400">
                  {new Date(w.requested_at).toLocaleDateString(loc, { day: "numeric", month: "short", year: "numeric", timeZone: "America/Port-au-Prince" })}
                  {" · "}
                  {w.method === "moncash" ? "MonCash" : "NatCash"}
                </span>
                <span className="font-semibold tabular-nums text-white">
                  {formatMicroUSD(w.amount_micro)}
                  {w.amount_htg != null && (
                    <span className="ml-2 text-xs font-normal text-zinc-500">
                      {Number(w.amount_htg).toLocaleString(loc)} HTG ({t("to {r}", { r: Number(w.htg_per_usd).toLocaleString(loc) })})
                    </span>
                  )}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs ring-1 ${WITHDRAWAL_STYLE[w.status]}`}>
                  {t(WITHDRAWAL_LABEL[w.status])}
                </span>
                {(w.admin_note || w.reference) && (
                  <span className="w-full text-xs text-zinc-500">
                    {w.reference && `${t("Referans")}: ${w.reference}`}
                    {w.reference && w.admin_note && " · "}
                    {w.admin_note}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          accent
          label={t("Lajan streams mwa sa a")}
          value={formatMicroUSD(d.month_streams_micro)}
          hint={t("{n} streams valid · estimasyon", { n: fmtInt(d.month_valid) })}
        />
        <Tile label={t("Streams valid ({n} jou)", { n: d.days })} value={fmtInt(d.totals.valid)} hint={d.totals.under_review > 0 ? t("{n} an verifikasyon", { n: fmtInt(d.totals.under_review) }) : undefined} />
        <Tile label={t("Koutè inik ({n} jou)", { n: d.days })} value={fmtInt(d.totals.listeners)} hint={t("{n} ekout an tout", { n: fmtInt(d.totals.plays) })} />
        <Tile label={t("Ekout ki rive {s} s", { s: d.settings.min_seconds })} value={`${reachedPct}%`} hint={t("Pi gwo pousantaj la, pi bon")} />
      </section>

      <div className="mt-6 space-y-6">
        <Panel title={t("Streams valid chak jou")} subtitle={t("Dènye {n} jou yo", { n: d.days })}>
          {d.totals.valid === 0 ? (
            <p className="py-8 text-center text-sm text-zinc-500">{t("Poko gen streams valid nan peryòd sa a.")}</p>
          ) : (
            <>
              <div className="flex h-44 items-end gap-[2px]" role="img" aria-label={t("Graf streams valid chak jou")}>
                {d.daily.map((x) => {
                  const v = Number(x.valid);
                  return (
                    <div key={x.day} className="group relative flex h-full flex-1 items-end">
                      <div className="w-full rounded-t-[4px] bg-citron-400/80 transition group-hover:bg-citron-300" style={{ height: `${v > 0 ? Math.max(3, (v / chartMax) * 100) : 1}%`, opacity: v > 0 ? 1 : 0.3 }} />
                      <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden w-max -translate-x-1/2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs shadow-xl group-hover:block">
                        <p className="font-semibold text-white">{fmtDay(x.day, { weekday: "short", day: "numeric", month: "short" })}</p>
                        <p className="text-zinc-300">{t("{n} streams valid", { n: fmtInt(v) })}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-zinc-500">
                <span>{fmtDay(d.daily[0].day, { day: "numeric", month: "short" })}</span>
                <span>{t("Jodi a")}</span>
              </div>
            </>
          )}
        </Panel>

        <Panel title={t("Chak chante")} subtitle={t("Dènye {n} jou yo · lajan an se pa ou sèlman (apre pataj yo)", { n: d.days })}>
          {d.tracks.length === 0 ? (
            <p className="py-4 text-center text-sm text-zinc-500">{t("Ou poko gen chante.")}</p>
          ) : (
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-zinc-500">
                  <tr className="border-b border-zinc-800">
                    <th className="px-2 py-2 font-medium">{t("Chante")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Ekout")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Valid")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Koutè")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Rive {s} s", { s: d.settings.min_seconds })}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Mwa sa a")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("An tout")}</th>
                    <th className="px-2 py-2 font-medium">{t("{n} jou", { n: d.days })}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {d.tracks.map((s) => {
                    const cover = s.cover_path ? supabase.storage.from("covers").getPublicUrl(s.cover_path).data.publicUrl : null;
                    const pct = s.plays > 0 ? Math.round((s.reached / s.plays) * 100) : 0;
                    return (
                      <tr key={s.song_id}>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-3">
                            {cover ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={cover} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover" />
                            ) : (
                              <div className="h-10 w-10 shrink-0 rounded-md bg-zinc-800" />
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-white">{s.title}</p>
                              <p className="text-xs text-zinc-500">
                                {s.owner ? t("Pa w · {p}% pou ou", { p: s.my_pct }) : t("Featuring · {p}% pou ou", { p: s.my_pct })}
                                {s.under_review > 0 && <span className="text-amber-400"> · {t("{n} an verifikasyon", { n: fmtInt(s.under_review) })}</span>}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-zinc-300">{fmtInt(s.plays)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-white">{fmtInt(s.valid)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-zinc-300">{fmtInt(s.listeners)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-zinc-300">{pct}%</td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-citron-300">{formatMicroUSD(s.month_micro)}</td>
                        <td className="px-2 py-2.5 text-right tabular-nums text-zinc-300">{formatMicroUSD(s.all_micro)}</td>
                        <td className="px-2 py-2.5">
                          <Spark values={(s.daily ?? []).map(Number)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <Panel title={t("Istwa chak mwa")} subtitle={t("Tout lajan ou nan kont USD a, mwa pa mwa")}>
          {d.history.length === 0 ? (
            <p className="py-4 text-center text-sm text-zinc-500">{t("Poko gen istwa.")}</p>
          ) : (
            <div className="-mx-2 overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-zinc-500">
                  <tr className="border-b border-zinc-800">
                    <th className="px-2 py-2 font-medium">{t("Mwa")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Streams valid")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Lajan streams")}</th>
                    <th className="px-2 py-2 text-right font-medium">{t("Don, kado ak vant")}</th>
                    <th className="px-2 py-2 font-medium">{t("Retrè peye")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {d.history.map((h) => (
                    <tr key={h.month} className="align-top">
                      <td className="px-2 py-2.5 font-semibold capitalize text-white">
                        {fmtDay(h.month, { month: "long", year: "numeric" })}
                        {Number(h.opening_micro) !== 0 && (
                          <p className="text-xs font-normal normal-case text-zinc-500">
                            {t("Balans depa (ansyen sistèm HTG): {x}", { x: formatMicroUSD(h.opening_micro) })}
                          </p>
                        )}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-zinc-300">{fmtInt(h.valid)}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-citron-300">{formatMicroUSD(h.streams_micro)}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-zinc-300">{formatMicroUSD(h.other_micro)}</td>
                      <td className="px-2 py-2.5 text-zinc-300">
                        {h.payouts.length === 0 ? (
                          <span className="text-zinc-600">-</span>
                        ) : (
                          <ul className="space-y-1">
                            {h.payouts.map((p, i) => (
                              <li key={i} className="tabular-nums">
                                {formatMicroUSD(p.micro)}
                                <span className="text-xs text-zinc-500">
                                  {" · "}
                                  {new Date(p.at).toLocaleDateString(loc, { day: "numeric", month: "short", timeZone: "America/Port-au-Prince" })}
                                  {p.htg != null && ` · ${Number(p.htg).toLocaleString(loc)} HTG`}
                                  {p.htg_per_usd != null && ` (${t("to {r}", { r: Number(p.htg_per_usd).toLocaleString(loc) })})`}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        <section className="rounded-2xl border border-zinc-800 p-6 text-sm text-zinc-400">
          <h2 className="font-bold text-white">{t("Kijan sa mache")}</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            <li>{t("Yon stream valid: yon moun ki konekte, ki konfime imèl li, koute omwen {s} segonn.", { s: d.settings.min_seconds })}</li>
            <li>{t("Maksimòm {n} streams valid pa koutè, pa chante, pa jou. Ekout pa w yo pa konte.", { n: d.settings.per_day })}</li>
            <li>{t("Tarif la: {x} pou 1000 streams valid. Si bidjè mwa a depase, tarif la bese menm jan pou tout atis.", { x: ratePer1000 })}</li>
            <li>{t("Lajan streams yon mwa vin disponib apre mwa a fèmen ak verifikasyon.")}</li>
            <li>{t("Retrè minimòm: {x}.", { x: formatMicroUSD(min) })}</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
