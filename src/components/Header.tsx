import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin";
import { MobileMenu, type MenuItem } from "@/components/MobileMenu";
import { BecomeArtistPrompt } from "@/components/registration/BecomeArtistPrompt";
import { HeaderSearch } from "@/components/search/HeaderSearch";
import { NotificationListener } from "@/components/inbox/NotificationListener";
import { ThemeToggle } from "@/components/ThemeToggle";
import { contestPublished } from "@/lib/contestServer";
import { SideRail, type RailItem } from "@/components/SideRail";
import { LineIcon } from "@/components/LineIcon";
import { getT } from "@/lib/i18n/server";

function Bell({ unread }: { unread: number }) {
  const t = getT();
  return (
    <Link
      href="/mesaj"
      className="relative flex h-9 w-9 items-center justify-center rounded-full text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
      aria-label={unread ? t("Mesaj ({n} nouvo)", { n: unread }) : t("Mesaj")}
    >
      <LineIcon name="bell" className="h-5 w-5" />
      {unread ? (
        <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-citron-400 px-1 text-[10px] font-bold text-zinc-950">
          {unread > 9 ? "9+" : unread}
        </span>
      ) : null}
    </Link>
  );
}


export async function Header() {
  const supabase = createClient();
  const t = getT();
  const { data: { user } } = await supabase.auth.getUser();

  const { data: profile } = user
    ? await supabase.from("profiles").select("display_name, role, status, avatar_url").eq("id", user.id).single()
    : { data: null };
  const admin = await isAdmin(supabase, user?.id);
  // Kantite mesaj ki poko li (RLS la limite l a pwòp mesaj itilizatè a)
  const { count: unread } = user
    ? await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null)
    : { count: 0 };

  // Manm afilye apwouve: lyen "Espas manm" nan meni an (erè = migration manm yo poko kouri)
  const { data: member } = user ? await supabase.from("members").select("status").eq("user_id", user.id).maybeSingle() : { data: null };
  const isArtist = profile?.role === "artist";
  // 🎄 Konkou Nwèl limen? (lyen yo parèt nan meni yo)
  const contestOn = await contestPublished().catch(() => false);
  const canUpload = isArtist && profile?.status === "approved";
  const displayName = profile?.display_name ?? user?.email ?? null;

  // Lyen yo pou meni ☰ telefòn nan (menm lyen ak header òdinatè a)
  const menuItems: MenuItem[] = [
    ...(canUpload ? [{ href: "/upload", label: t("Pibliye yon chante"), icon: "upload" as const, tone: "primary" as const }] : []),
    ...(user && !isArtist ? [{ href: "/vin-atis", label: t("Vin atis: pibliye mizik ou"), icon: "mic" as const, tone: "primary" as const }] : []),
    ...(isArtist ? [{ href: "/dashboard", label: t("Dashboard"), icon: "grid" as const, hint: t("Statistik, revni") }] : []),
    ...(contestOn ? [{ href: "/konkou", label: t("Konkou Nwèl"), icon: "gift" as const, hint: t("Vote pou lekòl ou") }] : []),
    { href: "/live", label: t("Live yo"), icon: "live" as const, hint: t("An dirèk kounye a"), tone: "live" as const },
    ...(isArtist ? [{ href: "/live/nouvo", label: t("Fè yon live"), icon: "mic" as const, hint: t("Pou atis Pro") }] : []),
    { href: "/mesaj", label: t("Mesaj"), icon: "bell" as const, hint: t("Notifikasyon"), badge: unread ? String(unread > 99 ? "99+" : unread) : undefined },
    isArtist && user
      ? { href: `/atis/${user.id}`, label: t("Paj atis mwen"), icon: "user" as const, hint: t("Pwofil piblik") }
      : { href: "/pwofil", label: t("Pwofil mwen"), icon: "user" as const, hint: t("Foto, non") },
    { href: "/kredi", label: t("Kredi mwen"), icon: "coin" as const, hint: t("Pou voye kado") },
    isArtist
      ? { href: "/dashboard/plan", label: t("Plan mwen"), icon: "star" as const, hint: t("Starter, Pro, badj") }
      : { href: "/plan", label: t("Plan ak pri"), icon: "star" as const, hint: t("Koutè, Starter, Pro") },
    { href: "/telechaje", label: t("Mizik offline"), icon: "download" as const, hint: t("San entènèt") },
    { href: "/sosyal", label: t("Sosyal"), icon: "chat" as const, hint: t("Nouvèl atis yo") },
    member?.status === "approved"
      ? { href: "/manm/dashboard", label: t("Espas manm"), icon: "star" as const, hint: t("Pseudo, kòb") }
      : { href: "/manm", label: t("Vin manm afilye"), icon: "star" as const, hint: t("Touche chak mwa") },
    ...(admin ? [{ href: "/admin", label: t("Admin"), icon: "shield" as const, hint: t("Jesyon sit la"), tone: "admin" as const }] : []),
  ];

  // Ba gòch la sou òdinatè: menm lyen yo, an 2 gwoup
  const railGroups: { title: string; items: RailItem[] }[] = [
    {
      title: t("Dekouvri"),
      items: [
        { href: "/", label: t("Akèy"), icon: "home", hint: t("Nouvo mizik") },
        { href: "/atis", label: t("Atis"), icon: "mic", hint: t("Tout atis yo") },
        { href: "/sosyal", label: t("Sosyal"), icon: "chat", hint: t("Nouvèl atis yo") },
        ...(contestOn ? [{ href: "/konkou", label: t("Konkou Nwèl"), icon: "gift" as const, hint: t("Vote pou lekòl ou") }] : []),
        { href: "/live", label: t("Live"), icon: "live", hint: t("An dirèk kounye a"), tone: "live" },
        { href: "/telechaje", label: t("Mizik offline"), icon: "download", hint: t("San entènèt") },
        { href: "/plan", label: t("Plan ak pri"), icon: "star", hint: t("Koutè, Starter, Pro") },
      ],
    },
    ...(user
      ? [
          {
            title: t("Espas mwen"),
            items: [
              ...(canUpload ? [{ href: "/upload", label: t("Pibliye yon chante"), icon: "upload" as const, hint: t("Nouvo mizik"), tone: "primary" as const }] : []),
              ...(!isArtist ? [{ href: "/vin-atis", label: t("Vin atis"), icon: "sparkle" as const, hint: t("Pibliye mizik ou"), tone: "primary" as const }] : []),
              ...(isArtist ? [{ href: "/dashboard", label: t("Espas atis"), icon: "grid" as const, hint: t("Statistik, revni") }] : []),
              ...(isArtist ? [{ href: "/dashboard/plan", label: t("Plan mwen"), icon: "star" as const, hint: t("Starter, Pro, badj") }] : []),
              { href: "/mesaj", label: t("Mesaj"), icon: "bell" as const, hint: t("Notifikasyon"), badge: unread ? String(unread > 99 ? "99+" : unread) : undefined },
              member?.status === "approved"
                ? { href: "/manm/dashboard", label: t("Espas manm"), icon: "star" as const, hint: t("Pseudo, kòb") }
                : { href: "/manm", label: t("Vin manm afilye"), icon: "star" as const, hint: t("Touche chak mwa") },
              { href: "/kredi", label: t("Kredi mwen"), icon: "coin" as const, hint: t("Pou voye kado") },
              ...(admin ? [{ href: "/admin", label: t("Admin"), icon: "shield" as const, hint: t("Jesyon sit la"), tone: "admin" as const }] : []),
            ] as RailItem[],
          },
        ]
      : []),
  ];

  return (
    <>
    {/* Ba gòch (òdinatè): bouton yo ak ikòn, li louvri lè w pase sourit la */}
    <SideRail
      groups={railGroups}
      user={user ? { name: displayName ?? "Mwen", avatarUrl: profile?.avatar_url ?? null, href: isArtist ? `/atis/${user.id}` : "/pwofil" } : null}
    />
    {/* pt safe-area: sou iPhone (app enstale), header a desann anba zòn kamera/lè a olye l kache anba l.
        Opak nèt (pa transparan, pa gen blur): paj la pa parèt dèyè l lè w ap woule, epi l rete estab
        (blur la te oblije rekalkile tout sa ki dèyè l chak fwa paj la bouje, sa te fè l tranble sou telefòn).
        translateZ(0): navigatè a mete header a sou pwòp kouch li, konsa li pa souke pandan scroll la. */}
    <header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950 pt-[env(safe-area-inset-top)] [transform:translateZ(0)]">
      {/* Nouvo mesaj an dirèk: son + ti kat (pou tout moun ki konekte) */}
      {user && <NotificationListener userId={user.id} />}
      {/* Koutè yo: ti kat "Ou se atis? Vin atis" */}
      {user && !isArtist && <BecomeArtistPrompt />}
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2 text-lg font-bold tracking-tight lg:hidden" aria-label={t("UpMizik: paj akèy")}>
          {/* Logo won UpMizik la */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.jpg" alt="" width={36} height={36} className="h-8 w-8 rounded-full bg-white object-cover" />
          <span className="text-white">
            <span className="text-citron-400">Up</span>Mizik
          </span>
        </Link>

        {/* Ba rechèch la nan mitan (òdinatè), oswa bouton 🔍 (telefòn) */}
        <div className="flex min-w-0 flex-1 justify-end md:justify-center md:px-4 lg:px-6">
          <HeaderSearch />
        </div>

        {/* ☀️ / 🌙 Mòd klè oswa sonb */}
        <ThemeToggle />

        {user ? (
          <>
            {/* ===== ÒDINATÈ (1024px+): rès bouton yo nan ba gòch la ===== */}
            <div className="hidden shrink-0 items-center lg:flex">
              <Bell unread={unread ?? 0} />
            </div>

            {/* ===== TELEFÒN: 🔔 + meni ☰ ===== */}
            <div className="flex shrink-0 items-center gap-1 lg:hidden">
              <Bell unread={unread ?? 0} />
              <MobileMenu items={menuItems} name={displayName} loggedIn role={isArtist ? "artist" : "listener"} avatarUrl={profile?.avatar_url ?? null} />
            </div>
          </>
        ) : (
          <nav className="flex shrink-0 items-center gap-1 sm:gap-2 lg:hidden">
            <Link href="/konekte" className="rounded-full px-3 py-1.5 text-sm font-semibold text-zinc-300 transition hover:text-white">
              {t("Konekte")}
            </Link>
            <Link
              href="/enskri"
              className="btn-primary rounded-full px-4 py-1.5 text-sm"
            >
              {t("Enskri")}
            </Link>
          </nav>
        )}
      </div>
    </header>
    </>
  );
}
