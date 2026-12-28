"use client";
import { tk } from "@/lib/i18n/core";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useT } from "@/components/LangProvider";

// Ikòn yo: liy (pa aktif) oswa ranpli (aktif), tankou yon app mobil
function HomeIcon({ active }: { active: boolean }) {
  return active ? (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden>
      <path d="M11.3 2.7a1 1 0 0 1 1.4 0l8.5 8a1 1 0 0 1 .3.7V20a2 2 0 0 1-2 2h-4.5v-6.5h-6V22H4.5a2 2 0 0 1-2-2v-8.6a1 1 0 0 1 .3-.7l8.5-8Z" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" aria-hidden>
      <path d="M3.5 11.4 12 3.5l8.5 7.9V20a1 1 0 0 1-1 1h-4.5v-6.5h-6V21H4.5a1 1 0 0 1-1-1v-8.6Z" />
    </svg>
  );
}

function MicIcon({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden>
      <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" fill={active ? "currentColor" : "none"} />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7" />
    </svg>
  );
}

function TreeIcon({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" aria-hidden>
      <path d="M12 2.5 7.5 9h2.5L6 14.5h3.5L5 20.5h14l-4.5-6H18L14 9h2.5L12 2.5Z" />
      <path d="M12 20.5V22" strokeLinecap="round" />
    </svg>
  );
}

// Twofe (Lucide "trophy", lisans ISC): Artist Contest
function TrophyIcon({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2z" fill={active ? "currentColor" : "none"} />
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
    </svg>
  );
}

// Reels: yon ekran videyo vètikal ak yon bouton jwe
function ReelsIcon({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinejoin="round" aria-hidden>
      <rect x="5" y="2.5" width="14" height="19" rx="3" fill={active ? "currentColor" : "none"} />
      <path d="M10.2 9.2v5.6L14.8 12l-4.6-2.8Z" fill={active ? "#09090b" : "currentColor"} stroke={active ? "#09090b" : "currentColor"} strokeWidth={1.4} />
    </svg>
  );
}

const REELS = { href: "/reels", label: tk("Reels"), Icon: ReelsIcon, match: (p: string) => p.startsWith("/reels") };

// Artist Contest pran plas Sosyal (Sosyal toujou nan meni ☰ a pou koutè ak vizitè yo)
const CONTEST = { href: "/artist-contest", label: tk("Contest"), Icon: TrophyIcon, match: (p: string) => p.startsWith("/artist-contest") };
const NWEL = { href: "/konkou", label: tk("Nwèl"), Icon: TreeIcon, match: (p: string) => p.startsWith("/konkou") };

const ITEMS = [
  { href: "/", label: tk("Akèy"), Icon: HomeIcon, match: (p: string) => p === "/" },
  { href: "/atis", label: tk("Atis"), Icon: MicIcon, match: (p: string) => p === "/atis" || p.startsWith("/atis/") },
];

// Ba navigasyon anba ekran an (telefòn sèlman)
// contest = konkou Nwèl la limen: bouton 🎄 Nwèl la pran plas Artist Contest pandan l limen
export function BottomNav({ contest = false }: { contest?: boolean }) {
  const { t } = useT();
  const pathname = usePathname();
  const items = [...ITEMS, REELS, contest ? NWEL : CONTEST];

  return (
    <nav
      aria-label={t("Navigasyon prensipal")}
      className="fixed inset-x-0 bottom-0 z-50 transform-gpu border-t border-zinc-800/80 bg-zinc-950 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-md grid-cols-4">
        {items.map(({ href, label, Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition active:scale-95 ${
                  active ? "text-white" : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                <span className={`flex h-8 w-14 items-center justify-center transition ${active ? "text-citron-400" : ""}`}>
                  <Icon active={active} />
                </span>
                {t(label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
