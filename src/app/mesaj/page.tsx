import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { Inbox, type InboxItem } from "@/components/inbox/Inbox";
import { PushToggle } from "@/components/push/PushControls";
import { getLang, getT } from "@/lib/i18n/server";
import { translateNotification } from "@/lib/i18n/notifications";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t("Mesaj")} | UpMizik` };
}

export default async function InboxPage() {
  const t = await getT();
  const lang = await getLang();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/konekte");

  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, body, link, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  const items: InboxItem[] = (data ?? []).map((n) => ({
    id: n.id,
    type: n.type,
    title: translateNotification(n.title, lang),
    body: translateNotification(n.body, lang),
    link: n.link,
    readAt: n.read_at,
    createdAt: n.created_at,
  }));
  const unread = items.filter((i) => !i.readAt).length;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-extrabold tracking-tight text-white">{t("Mesaj")}</h1>
      <p className="mt-1 text-zinc-400">
        {unread > 0 ? t("Ou gen {n} nouvo mesaj.", { n: unread }) : t("Notifikasyon ak mesaj ekip UpMizik la.")}
      </p>
      {/* Notifikasyon push sou aparèy sa a */}
      <div className="mt-6">
        <PushToggle />
      </div>
      <div className="mt-8">
        <Inbox items={items} />
      </div>
    </div>
  );
}
