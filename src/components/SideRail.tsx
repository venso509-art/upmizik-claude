"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/auth/actions";
import { LineIcon, type LineIconName } from "@/components/LineIcon";
import { useT } from "@/components/LangProvider";

// ===== Ba navigasyon sou bò gòch (òdinatè sèlman, 1024px+) =====
// Fèmen: yon kolòn ikòn (76px). Lè w pase sourit la sou li: li louvri (248px) sou paj la, non chak bouton parèt.
// Telefòn yo kontinye itilize ba anba a + meni ☰ a.

export type RailItem = {
  href: string;
  label: string;
  icon: LineIconName;
  hint?: string;
  badge?: string;
  tone?: "primary" | "live" | "admin";
};

export function SideRail({
  groups,
  user,
}: {
  groups: { title: string; items: RailItem[] }[];
  user: { name: string; avatarUrl: string | null; href: string } | null;
}) {
  const { t } = useT();
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

  return (
    <aside
      aria-label={t("Navigasyon prensipal")}
      className="group/rail fixed inset-y-0 left-0 z-[45] hidden w-[76px] flex-col overflow-hidden border-r border-zinc-800/80 bg-zinc-950 pt-[env(safe-area-inset-top)] transition-[width] duration-200 ease-out hover:w-[248px] focus-within:w-[248px] lg:flex"
    >

      {/* Logo + non sit la */}
      <Link href="/" className="relative flex h-16 shrink-0 items-center gap-3 px-[18px]" aria-label={t("UpMizik: paj akèy")}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.jpg" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-full bg-white object-cover" />
        <span className="whitespace-nowrap text-lg font-bold tracking-tight opacity-0 transition duration-300 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100">
          <span className="text-citron-400">Up</span>
          <span className="text-white">Mizik</span>
        </span>
      </Link>

      <nav className="relative flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-3 py-3 [scrollbar-width:none]">
        {groups.map((g) => (
          <div key={g.title}>
            {/* Tit gwoup la: yon ti liy lè ba a fèmen, tèks la lè l louvri */}
            <p className="relative mb-1.5 flex h-4 items-center px-3 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              <span className="absolute left-3 h-px w-6 bg-white/10 transition-opacity duration-200 group-hover/rail:opacity-0 group-focus-within/rail:opacity-0" aria-hidden />
              <span className="whitespace-nowrap opacity-0 transition duration-300 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100">{g.title}</span>
            </p>
            <ul className="space-y-1">
              {g.items.map((it) => {
                const active = isActive(it.href);
                const primary = it.tone === "primary";
                return (
                  <li key={it.href}>
                    <Link
                      href={it.href}
                      title={it.label}
                      aria-current={active ? "page" : undefined}
                      className={`group/item relative flex h-11 items-center gap-3 rounded-lg px-[11px] transition duration-150 ${
                        primary
                          ? "bg-citron-400 text-zinc-950 hover:bg-citron-300"
                          : active
                            ? "bg-zinc-800 text-white"
                            : "text-zinc-400 hover:bg-zinc-900 hover:text-white"
                      }`}
                    >
                      {/* Ba jòn sou bò gòch paj kote w ye a */}
                      {active && !primary && <span className="absolute -left-3 top-2.5 h-6 w-[3px] rounded-r-full bg-citron-400" aria-hidden />}
                      <span
                        className={`relative flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-md transition duration-150 ${
                          primary
                            ? "text-zinc-950"
                            : active
                              ? "text-citron-400"
                              : it.tone === "live"
                                ? "text-red-400"
                                : it.tone === "admin"
                                  ? "text-amber-300"
                                  : ""
                        }`}
                      >
                        <LineIcon name={it.icon} className="h-[19px] w-[19px]" />
                        {it.tone === "live" && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-red-500" aria-hidden />}
                        {it.badge && (
                          <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-citron-400 px-1 text-[10px] font-bold text-zinc-950 ring-2 ring-zinc-950">
                            {it.badge}
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 -translate-x-1 whitespace-nowrap opacity-0 transition duration-300 group-hover/rail:translate-x-0 group-hover/rail:opacity-100 group-focus-within/rail:translate-x-0 group-focus-within/rail:opacity-100">
                        <span className={`block text-sm font-semibold leading-tight ${it.tone === "admin" && !active ? "text-amber-300" : ""}`}>{it.label}</span>
                        {it.hint && <span className={`block text-[11px] leading-tight ${primary ? "text-zinc-950/70" : "text-zinc-500"}`}>{it.hint}</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Anba: kont moun nan (oswa Konekte / Enskri) */}
      <div className="relative border-t border-white/10 p-3">
        {user ? (
          <div className="flex items-center gap-3 rounded-2xl px-[7px] py-1.5">
            <Link href={user.href} title={user.name} className="relative shrink-0">
              <span className="relative block h-9 w-9 overflow-hidden rounded-full bg-zinc-800">
                {user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center text-sm font-semibold text-white">{user.name.charAt(0).toUpperCase()}</span>
                )}
              </span>
            </Link>
            <Link href={user.href} className="min-w-0 flex-1 whitespace-nowrap opacity-0 transition duration-300 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100">
              <span className="block truncate text-sm font-semibold text-white">{user.name}</span>
              <span className="block text-[11px] text-zinc-500">{t("Wè pwofil mwen")}</span>
            </Link>
            <form action={logout} className="opacity-0 transition duration-300 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100">
              <button
                type="submit"
                title={t("Dekonekte")}
                aria-label={t("Dekonekte")}
                className="flex h-9 w-9 items-center justify-center rounded-full text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
              >
                <LineIcon name="logout" className="h-[18px] w-[18px]" />
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-2">
            <Link href="/enskri" title={t("Enskri")} className="flex h-11 items-center gap-3 rounded-lg bg-citron-400 px-[11px] font-semibold text-zinc-950 hover:bg-citron-300">
              <LineIcon name="star" className="h-[19px] w-[19px] shrink-0" />
              <span className="whitespace-nowrap text-sm opacity-0 transition duration-300 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100">{t("Enskri gratis")}</span>
            </Link>
            <Link href="/konekte" title={t("Konekte")} className="flex h-11 items-center gap-3 rounded-lg px-[11px] font-semibold text-zinc-300 hover:bg-zinc-900 hover:text-white">
              <LineIcon name="user" className="h-[19px] w-[19px] shrink-0" />
              <span className="whitespace-nowrap text-sm opacity-0 transition duration-300 group-hover/rail:opacity-100 group-focus-within/rail:opacity-100">{t("Konekte")}</span>
            </Link>
          </div>
        )}
      </div>
    </aside>
  );
}
