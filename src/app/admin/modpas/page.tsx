import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { PasswordResetList, type AdminPasswordReset } from "@/components/admin/PasswordResetList";

export const metadata: Metadata = { title: "Admin: Modpas | UpMizik" };

const TABS = [
  { key: "auto", label: "📧 Imèl otomatik", statuses: [] },
  { key: "pending", label: "⏳ Pou voye", statuses: ["pending"] },
  { key: "sent", label: "📨 Voye", statuses: ["sent"] },
  { key: "done", label: "✅ Fini", statuses: ["used", "locked", "cancelled"] },
] as const;

type Row = {
  id: string;
  email: string;
  contact_kind: AdminPasswordReset["contactKind"];
  contact: string;
  code: string;
  status: AdminPasswordReset["status"];
  attempts: number;
  created_at: string;
  expires_at: string;
  sent_at: string | null;
  used_at: string | null;
  user: { display_name: string } | { display_name: string }[] | null;
};

type AutoRow = {
  id: string;
  email: string;
  created_at: string;
  completed_at: string | null;
  user: { display_name: string } | { display_name: string }[] | null;
};

const fmt = (iso: string) => new Date(iso).toLocaleString("fr-HT", { dateStyle: "short", timeStyle: "short" });

// Moun ki bliye modpas yo mande yon kòd; admin nan voye l ba yo sou WhatsApp oswa pa imèl
export default async function AdminPasswordResetsPage(props: { searchParams: Promise<{ status?: string }> }) {
  const searchParams = await props.searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");
  if (!(await isAdmin(supabase, user.id))) redirect("/");

  const tab = TABS.find((t) => t.key === searchParams.status) ?? TABS[0];
  const autoPromise = supabase
    .from("password_reset_emails")
    .select("id, email, created_at, completed_at, user:profiles!password_reset_emails_user_id_fkey(display_name)")
    .order("created_at", { ascending: false })
    .limit(100)
    .returns<AutoRow[]>();
  const autoCount = supabase.from("password_reset_emails").select("id", { count: "exact", head: true });
  const [{ data: autoData }, { count: autoTotal }] = await Promise.all([autoPromise, autoCount]);
  const [{ data, error }, ...counts] = await Promise.all([
    supabase
      .from("password_resets")
      .select("id, email, contact_kind, contact, code, status, attempts, created_at, expires_at, sent_at, used_at, user:profiles!password_resets_user_id_fkey(display_name)")
      .in("status", [...tab.statuses])
      .order("created_at", { ascending: false })
      .limit(100)
      .returns<Row[]>(),
    ...TABS.map((t) => t.statuses.length === 0 ? Promise.resolve({ count: autoTotal ?? 0 }) : supabase.from("password_resets").select("id", { count: "exact", head: true }).in("status", [...t.statuses])),
  ]);

  // Phone saved on each account, to compare with the number the requester typed
  const ids = (data ?? []).map((r) => r.id);
  const { data: phones } = ids.length
    ? await supabase.rpc("admin_password_reset_phones", { p_ids: ids })
    : { data: [] };
  const phoneById = new Map(((phones ?? []) as { reset_id: string; account_phone: string | null }[]).map((p) => [p.reset_id, p.account_phone]));

  const requests: AdminPasswordReset[] = (data ?? []).map((r) => {
    const u = Array.isArray(r.user) ? r.user[0] : r.user;
    return {
      id: r.id,
      name: u?.display_name ?? "Itilizatè",
      email: r.email,
      contactKind: r.contact_kind,
      contact: r.contact,
      accountPhone: phoneById.get(r.id) ?? null,
      code: r.code,
      status: r.status,
      attempts: r.attempts,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      sentAt: r.sent_at,
      usedAt: r.used_at,
    };
  });

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <AdminTabs />

      <h1 className="text-3xl font-extrabold tracking-tight text-white">🔑 Demann chanje modpas</h1>
      <p className="mt-1 text-zinc-400">
        Pa imèl: kòd la pati otomatikman nan imèl kont lan (noreply@upmizik.com), ou pa gen anyen pou fè. Pa WhatsApp (moun ki pa ka louvri
        imèl yo ankò): voye kòd la ba yo, epi verifye non an ak imèl la anvan.
      </p>

      <nav className="mt-6 flex flex-wrap gap-2">
        {TABS.map((t, i) => (
          <Link
            key={t.key}
            href={`/admin/modpas?status=${t.key}`}
            className={`rounded-full px-3 py-1.5 text-sm transition ${
              tab.key === t.key ? "bg-citron-400 font-semibold text-zinc-950" : "bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
            }`}
          >
            {t.label} <span className="opacity-70">({counts[i].count ?? 0})</span>
          </Link>
        ))}
      </nav>

      {tab.key === "auto" ? (
        <div className="mt-6 divide-y divide-zinc-800 rounded-xl border border-zinc-800">
          {(autoData ?? []).length === 0 ? (
            <p className="p-4 text-sm text-zinc-400">Pa gen demann imèl otomatik pou kounye a.</p>
          ) : (
            (autoData ?? []).map((r) => {
              const u = Array.isArray(r.user) ? r.user[0] : r.user;
              return (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold text-white">{u?.display_name ?? "Itilizatè"}</p>
                    <p className="truncate text-zinc-400">{r.email}</p>
                  </div>
                  <div className="text-right text-zinc-400">
                    <p>Kòd voye: {fmt(r.created_at)}</p>
                    <p className={r.completed_at ? "text-emerald-400" : "text-zinc-500"}>
                      {r.completed_at ? `Modpas chanje: ${fmt(r.completed_at)}` : "Poko chanje modpas li"}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : error ? (
        <p className="mt-6 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          Paj la pa ka chaje demann yo. Kouri migration 20261205000000_password_reset_codes.sql nan Supabase.
        </p>
      ) : (
        <div className="mt-6">
          <PasswordResetList requests={requests} />
        </div>
      )}
    </div>
  );
}
