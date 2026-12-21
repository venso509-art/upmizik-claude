import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DONATION_METHODS, formatHTG, formatUSD, type DonationMethod } from "@/lib/donations";
import {
  ARTIST_SHARE_PERCENT,
  PAYOUT_BADGE,
  PAYOUT_WAIT_MONTHS,
  PLATFORM_FEE_PERCENT,
  formatDate,
  toBalance,
  type BalanceRow,
  type PayoutStatus,
} from "@/lib/finance";
import { DashboardTabs } from "@/components/dashboard/DashboardTabs";
import { PinForm } from "@/components/finance/PinForm";
import { StatusBadge } from "@/components/StatusBadge";
import { getSettings } from "@/lib/settings-server";
import { monthlyFeeHtg } from "@/lib/settings";
import { getT } from "@/lib/i18n/server";
import { formatMicroUSD } from "@/lib/money";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t("Revni & Finans")} | UpMizik` };
}

// Kado fanatik yo voye sou mizik la ak kredi (my_song_gifts)
type GiftRow = {
  id: string;
  sender_name: string;
  message: string | null;
  song_title: string | null; // null = kado sou pwofil la
  gift_label: string;
  quantity: number;
  amount_htg: number;
  my_share_htg: number;
  collab_share_htg: number;
  received_at: string;
};

type SaleRow = {
  id: string;
  item_title: string;
  is_release: boolean;
  buyer_name: string;
  credits: number;
  amount_htg: number;
  my_share_htg: number;
  collab_share_htg: number;
  sold_at: string;
};

type DonationRow = {
  id: string;
  donor_name: string | null;
  message: string | null;
  song_title: string | null;
  method: DonationMethod;
  amount_usd: number;
  amount_htg: number;
  my_share_htg: number;
  collab_share_htg: number;
  received_at: string;
};

type PayoutRow = {
  id: string;
  method: DonationMethod;
  phone: string;
  amount_htg: number;
  status: PayoutStatus;
  reference: string | null;
  admin_note: string | null;
  created_at: string;
};

type PrivateInfo = { phone: string | null; has_pin: boolean; pin_locked_until: string | null };

function MoneyCard({ label, value, text, hint, highlight }: { label: string; value: number; text?: string; hint?: string; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl border p-5 ${highlight ? "border-fuchsia-500/40 bg-gradient-to-br from-fuchsia-900/40 to-violet-950/40" : "border-zinc-800 bg-zinc-900/60"}`}>
      <p className="text-sm text-zinc-400">{label}</p>
      <p className={`mt-2 font-extrabold tracking-tight text-white ${highlight ? "text-4xl" : "text-2xl"}`}>{text ?? formatHTG(value)}</p>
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

export default async function FinancePage() {
  const t = await getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");

  const { data: profile } = await supabase.from("profiles").select("role, status").eq("id", user.id).single();
  // Espas atis la (finans enkli) louvri sèlman apre admin nan valide kont lan
  if (profile?.role !== "artist" || profile.status !== "approved") redirect("/dashboard");

  const [balanceRes, usdRes, donationsRes, payoutsRes, privateRes, settings] = await Promise.all([
    supabase.rpc("artist_balance", { p_artist_id: user.id }),
    supabase.rpc("artist_balance_usd", { p_artist_id: user.id }),
    supabase.rpc("my_donations"),
    supabase
      .from("payouts")
      .select("id, method, phone, amount_htg, status, reference, admin_note, created_at")
      .eq("artist_id", user.id)
      .order("created_at", { ascending: false })
      .returns<PayoutRow[]>(),
    supabase.rpc("my_private_info"),
    getSettings(),
  ]);
  // Erè = migration kado mizik la poko kouri → lis vid
  const gifts = ((await supabase.rpc("my_song_gifts")).data ?? []) as GiftRow[];
  // 🛒 Mizik atis la vann (vid si migration vant lan poko kouri)
  const sales = ((await supabase.rpc("my_music_sales")).data ?? []) as SaleRow[];

  const balance = toBalance((balanceRes.data as BalanceRow[] | null)?.[0]);
  // Withdrawals are in USD now: available, paid and pending come from the USD ledger
  const usd = ((usdRes.data as { available_micro: number; paid_out_micro: number; pending_withdrawal_micro: number }[] | null) ?? [])[0];
  const donations = (donationsRes.data ?? []) as DonationRow[];
  const payouts = payoutsRes.data ?? [];
  const priv = ((privateRes.data as PrivateInfo[] | null) ?? [])[0];
  const hasPin = Boolean(priv?.has_pin);

  // Poukisa atis la poko ka mande retrè (si se ka a)
  const eligible = balance.eligibleFrom ? new Date(balance.eligibleFrom) <= new Date() : false;
  let disabledReason: string | undefined;
  if (!eligible)
    disabledReason = balance.eligibleFrom
      ? `Ou ka kòmanse mande retrè apati ${formatDate(balance.eligibleFrom)} (${PAYOUT_WAIT_MONTHS} mwa apre kont ou apwouve). Lajan ou ap kontinye ogmante jiska lè sa a.`
      : `Ou ka mande retrè ${PAYOUT_WAIT_MONTHS} mwa apre kont ou apwouve.`;
  else if (!hasPin) disabledReason = t("Kreye PIN retrè ou anba a anvan ou mande yon retrè.");

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <DashboardTabs />

      <h1 className="text-3xl font-extrabold tracking-tight text-white">{t("Revni & Finans")}</h1>
      <p className="mt-1 text-zinc-400">{t("Swiv lajan fanatik ou yo voye ba ou, epi retire l sou MonCash oswa NatCash.")}</p>

      {/* ===== RÈG YO ===== */}
      <section className="mt-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 p-5">
        <div className="flex h-3 overflow-hidden rounded-full">
          <div className="bg-fuchsia-500" style={{ width: `${ARTIST_SHARE_PERCENT}%` }} />
          <div className="ml-0.5 flex-1 bg-zinc-600" />
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm">
          <span className="text-zinc-300">
            <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-fuchsia-500" />
            <span className="font-bold text-white">{ARTIST_SHARE_PERCENT}%</span> pou ou ak kolaboratè ou yo
          </span>
          <span className="text-zinc-400">
            <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-zinc-600" />
            <span className="font-bold text-zinc-200">{PLATFORM_FEE_PERCENT}%</span> pou UpMizik
          </span>
        </div>
        <ul className="mt-4 grid gap-2 text-sm text-zinc-400 sm:grid-cols-2">
          <li>{t("Chak don valide: {n}% pataje ant ou menm ak moun ou bay royalties sou chante a.", { n: ARTIST_SHARE_PERCENT })}</li>
          {settings.monthlyFeeUsd > 0 && (
            <li>
              {t("Chak mwa ou touche: {usd} ({htg}) frè platfòm. Mwa ou pa touche, ou pa peye anyen.", { usd: formatUSD(settings.monthlyFeeUsd), htg: formatHTG(monthlyFeeHtg(settings)) })}
            </li>
          )}
          <li>{t("Lajan yon mwa vin disponib depi mwa a fini.")}</li>
          <li>{t("Premye retrè posib {n} mwa apre kont ou apwouve. Apre sa, nenpòt ki lè.", { n: PAYOUT_WAIT_MONTHS })}</li>
        </ul>
      </section>

      {/* ===== BALANS ===== */}
      <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MoneyCard label={t("Balans disponib")} value={0} text={formatMicroUSD(usd?.available_micro ?? 0)} hint={t("Sa ou ka retire kounye a")} highlight />
        <MoneyCard label={t("Mwa sa a")} value={balance.currentMonthHtg} hint={t("Ap disponib depi mwa a fini")} />
        <MoneyCard label={t("Total touche")} value={balance.earnedHtg} hint={t("{n} don valide (pa w apre splits)", { n: balance.donationCount })} />
        {(settings.monthlyFeeUsd > 0 || balance.feesHtg > 0) && (
          <MoneyCard label={t("Frè mansyèl yo")} value={balance.feesHtg} hint={t("{usd} pou chak mwa ou te touche", { usd: formatUSD(settings.monthlyFeeUsd) })} />
        )}
        <MoneyCard label={t("Deja peye")} value={0} text={formatMicroUSD(usd?.paid_out_micro ?? 0)} />
        <MoneyCard label={t("Retrè an atant")} value={0} text={formatMicroUSD(usd?.pending_withdrawal_micro ?? 0)} />
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-6">
          {/* ===== PIN ===== */}
          <Panel title={t("PIN retrè")} subtitle={t("Ou bezwen l pou konfime chak retrè.")}>
            {priv?.pin_locked_until && new Date(priv.pin_locked_until) > new Date() && (
              <p className="mb-4 rounded-lg border border-red-900 bg-red-950/50 px-4 py-3 text-sm text-red-300">
                {t("Twòp move PIN. Retrè yo bloke jiska {time}.", { time: new Date(priv.pin_locked_until).toLocaleTimeString("fr-HT", { hour: "2-digit", minute: "2-digit", timeZone: "America/Port-au-Prince" }) })}
              </p>
            )}
            <PinForm hasPin={hasPin} />
          </Panel>

          {/* ===== FÒM RETRÈ ===== */}
          <Panel title={t("Mande yon retrè")} subtitle={t("Lajan an ap voye sou nimewo MonCash oswa NatCash ou.")}>
            {/* Withdrawals moved to USD (payouts phase 5b) */}
            <div className="rounded-xl border border-citron-400/30 bg-citron-400/5 p-5 text-sm text-zinc-300">
              <p>{t("Retrè yo fèt an USD kounye a. Mande retrè ou sou paj Streams ak lajan an.")}</p>
              {disabledReason && <p className="mt-2 text-xs text-zinc-500">{disabledReason}</p>}
              <Link href="/dashboard/streams#retre" className="mt-4 inline-block rounded-lg bg-citron-400 px-4 py-2 text-sm font-bold text-zinc-950 transition hover:bg-citron-300">
                {t("Streams ak lajan")}
              </Link>
            </div>
          </Panel>
        </div>

        {/* ===== ISTWA RETRÈ ===== */}
        <Panel title={t("Demann retrè ou yo")}>
          {payouts.length === 0 ? (
            <p className="py-8 text-center text-sm text-zinc-500">{t("Ou poko mande okenn retrè.")}</p>
          ) : (
            <ul className="divide-y divide-zinc-800">
              {payouts.map((p) => (
                <li key={p.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-white">{formatHTG(Number(p.amount_htg))}</p>
                    <p className="text-xs text-zinc-500">
                      {DONATION_METHODS[p.method].label} · {p.phone} · {formatDate(p.created_at)}
                    </p>
                    {p.status === "paid" && p.reference && <p className="mt-1 text-xs text-emerald-300">Referans: {p.reference}</p>}
                    {p.status === "rejected" && p.admin_note && <p className="mt-1 text-xs text-red-300">Rezon: {p.admin_note}</p>}
                  </div>
                  <StatusBadge {...PAYOUT_BADGE[p.status]} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* ===== ISTWA DON ===== */}
      <div className="mt-6 space-y-6">
        <Panel title={t("Istwa don ou resevwa")} subtitle={t("Sèlman don ekip UpMizik la deja valide.")}>
          {donations.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-4xl">💝</p>
              <p className="mt-3 text-sm text-zinc-400">{t("Ou poko resevwa don. Pataje mizik ou pou fanatik ou yo ka sipòte w!")}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-zinc-500">
                  <tr className="border-b border-zinc-800">
                    <th className="py-2 pr-3 font-medium">{t("Dat")}</th>
                    <th className="py-2 pr-3 font-medium">{t("Donatè")}</th>
                    <th className="py-2 pr-3 font-medium">{t("Chante")}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t("Montan")}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t("Kolaboratè")}</th>
                    <th className="py-2 text-right font-medium">{t("Pa w")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {donations.map((d) => (
                    <tr key={d.id} className="align-top">
                      <td className="py-3 pr-3 text-zinc-400">{formatDate(d.received_at)}</td>
                      <td className="py-3 pr-3">
                        <p className="text-white">{d.donor_name ?? t("Anonim")}</p>
                        {d.message && <p className="mt-0.5 max-w-xs text-xs italic text-zinc-500">« {d.message} »</p>}
                      </td>
                      <td className="py-3 pr-3 text-zinc-300">{d.song_title ?? "—"}</td>
                      <td className="py-3 pr-3 text-right tabular-nums text-zinc-300">
                        {formatUSD(Number(d.amount_usd))}
                        <span className="block text-xs text-zinc-500">{formatHTG(Number(d.amount_htg))}</span>
                      </td>
                      <td className="py-3 pr-3 text-right tabular-nums text-zinc-400">
                        {Number(d.collab_share_htg) > 0 ? formatHTG(Number(d.collab_share_htg)) : "—"}
                      </td>
                      <td className="py-3 text-right font-semibold tabular-nums text-emerald-300">{formatHTG(Number(d.my_share_htg))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>

        {sales.length > 0 && (
          <Panel title={t("Mizik ou vann")} subtitle={t("Fanatik yo achte yo ak kredi. Pa w la deja nan balans ou.")}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-zinc-500">
                  <tr className="border-b border-zinc-800">
                    <th className="py-2 pr-3 font-medium">{t("Dat")}</th>
                    <th className="py-2 pr-3 font-medium">{t("Achtè")}</th>
                    <th className="py-2 pr-3 font-medium">Mizik</th>
                    <th className="py-2 pr-3 text-right font-medium">{t("Pri")}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t("Kolaboratè")}</th>
                    <th className="py-2 text-right font-medium">{t("Pa w")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {sales.map((s) => (
                    <tr key={s.id} className="align-top">
                      <td className="py-3 pr-3 text-zinc-400">{formatDate(s.sold_at)}</td>
                      <td className="py-3 pr-3 text-white">{s.buyer_name}</td>
                      <td className="py-3 pr-3 text-zinc-300">
                        
                        {s.item_title}
                      </td>
                      <td className="py-3 pr-3 text-right tabular-nums text-zinc-300">
                        {t("{n} kredi", { n: s.credits.toLocaleString("fr-HT") })}
                        <span className="block text-xs text-zinc-500">{formatHTG(Number(s.amount_htg))}</span>
                      </td>
                      <td className="py-3 pr-3 text-right tabular-nums text-zinc-400">
                        {Number(s.collab_share_htg) > 0 ? formatHTG(Number(s.collab_share_htg)) : "—"}
                      </td>
                      <td className="py-3 text-right font-semibold tabular-nums text-emerald-300">{formatHTG(Number(s.my_share_htg))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        <Panel title={t("Kado sou mizik ou")} subtitle={t("Fanatik yo voye yo ak kredi pandan y ap koute. Pa w la deja nan balans ou.")}>
          {gifts.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-4xl">🎁</p>
              <p className="mt-3 text-sm text-zinc-400">{t("Ou poko resevwa kado sou mizik ou. Fanatik ki konekte yo ka voye sou chak chante.")}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-zinc-500">
                  <tr className="border-b border-zinc-800">
                    <th className="py-2 pr-3 font-medium">{t("Dat")}</th>
                    <th className="py-2 pr-3 font-medium">{t("Fanatik")}</th>
                    <th className="py-2 pr-3 font-medium">{t("Chante")}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t("Kado")}</th>
                    <th className="py-2 pr-3 text-right font-medium">{t("Kolaboratè")}</th>
                    <th className="py-2 text-right font-medium">{t("Pa w")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {gifts.map((g) => (
                    <tr key={g.id} className="align-top">
                      <td className="py-3 pr-3 text-zinc-400">{formatDate(g.received_at)}</td>
                      <td className="py-3 pr-3">
                        <p className="text-white">{g.sender_name}</p>
                        {g.message && <p className="mt-0.5 max-w-xs text-xs italic text-zinc-500">« {g.message} »</p>}
                      </td>
                      <td className="py-3 pr-3 text-zinc-300">{g.song_title ?? t("Pwofil ou")}</td>
                      <td className="py-3 pr-3 text-right tabular-nums text-zinc-300">
                        {g.gift_label} x{g.quantity}
                        <span className="block text-xs text-zinc-500">{formatHTG(Number(g.amount_htg))}</span>
                      </td>
                      <td className="py-3 pr-3 text-right tabular-nums text-zinc-400">
                        {Number(g.collab_share_htg) > 0 ? formatHTG(Number(g.collab_share_htg)) : "—"}
                      </td>
                      <td className="py-3 text-right font-semibold tabular-nums text-emerald-300">{formatHTG(Number(g.my_share_htg))}</td>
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
