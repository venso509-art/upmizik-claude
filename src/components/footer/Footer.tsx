import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { CONTACT_EMAIL } from "@/lib/site";
import { NewsletterForm } from "./NewsletterForm";
import { SocialIcons } from "./SocialIcons";
import { LineIcon } from "@/components/LineIcon";
import { ARTIST_PROMOS, VISITOR_PROMOS, promoForNow } from "@/lib/footerPromos";
import { getT } from "@/lib/i18n/server";
import { LangSwitcher } from "./LangSwitcher";

type FooterLink = { href: string; label: string; icon: React.ReactNode; badge?: string };

// Yon kolòn lyen senp (tankou Spotify): tit, epi lyen tèks
function FooterLinks({ title, links }: { title: string; accent?: string; links: FooterLink[] }) {
  return (
    <div>
      <p className="text-sm font-bold text-white">{title}</p>
      <ul className="mt-4 space-y-2.5">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="inline-flex items-center gap-2 text-sm text-zinc-400 transition hover:text-white hover:underline"
            >
              {l.label}
              {l.badge && <span className="rounded bg-red-600 px-1 py-0.5 text-[9px] font-bold leading-none text-white">{l.badge}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export async function Footer() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase.from("profiles").select("display_name, role").eq("id", user.id).single()
    : { data: null };
  const year = new Date().getFullYear();
  const isArtist = profile?.role === "artist";
  // Kat envitasyon an: yon lòt mesaj chak 2 èdtan
  const promo = promoForNow(isArtist ? ARTIST_PROMOS : VISITOR_PROMOS);
  const t = await getT();

  return (
    // pb-24: pou ba lektè a (fiks anba ekran an) pa kouvri dènye liy lan; pb-44 sou telefòn pou ba navigasyon an tou
    <footer className="relative mt-16 border-t border-zinc-800/80 bg-zinc-950 pb-44 md:pb-24">

      <div className="relative mx-auto max-w-6xl px-4">
        {/* ===== GWO KAT ENVITASYON (atis) ===== */}
        <div className="relative -mb-2 mt-10 overflow-hidden rounded-2xl bg-zinc-900 p-6 sm:p-8">
          <div className="relative flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {t(promo.badge)}
              </p>
              <h2 className="mt-2 text-balance text-2xl font-bold leading-tight tracking-tight text-white sm:text-3xl">
                {t(promo.title)} <span className="text-citron-400">{t(promo.hl)}</span>
                {promo.after ? t(promo.after) : null}
              </h2>
              <p className="mt-2 max-w-lg text-sm text-zinc-400">{t(promo.body)}</p>
            </div>
            <Link
              href={promo.href}
              className="btn-primary inline-flex shrink-0 items-center gap-2 rounded-full px-6 py-3 text-base transition hover:scale-[1.02]"
            >
              {t(promo.cta)}
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-12 pb-12 pt-14 lg:grid-cols-[1.35fr_1fr_1fr_1.5fr] lg:gap-x-10">
          {/* Mak la + rezo sosyal */}
          <div className="col-span-2 lg:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.jpg" alt="" width={36} height={36} className="h-9 w-9 rounded-full bg-white object-cover" />
              <span>
                <span className="text-citron-400">Up</span>
                <span className="text-white">Mizik</span>
              </span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-zinc-400">
              {t("Platfòm mizik 100% ayisyen. Koute, sipòte atis yo, epi pataje bèl mizik nou an ak mond lan.")}
            </p>
            <div className="mt-6">
              <SocialIcons />
            </div>
          </div>

          <FooterLinks
            title={t("Dekouvri")}
            accent="bg-citron-400"
            links={[
              { href: "/", label: t("Akèy"), icon: <LineIcon name="home" /> },
              { href: "/#nouvo", label: t("Nouvo mizik"), icon: <LineIcon name="sparkle" /> },
              { href: "/atis", label: t("Atis yo"), icon: <LineIcon name="mic" /> },
              { href: "/live", label: "Live", icon: <LineIcon name="live" />, badge: "LIVE" },
              { href: "/sosyal", label: t("Sosyal"), icon: <LineIcon name="chat" /> },
              { href: "/chache", label: t("Chache"), icon: <LineIcon name="search" /> },
              { href: "/telechaje", label: t("Mizik offline"), icon: <LineIcon name="download" /> },
            ]}
          />

          <FooterLinks
            title={t("Pou atis")}
            accent="bg-fuchsia-500"
            links={[
              { href: "/enskri?wol=atis", label: t("Enskri kòm atis"), icon: <LineIcon name="star" /> },
              { href: "/plan", label: t("Plan ak pri"), icon: <LineIcon name="coin" /> },
              { href: "/dashboard", label: t("Espas atis"), icon: <LineIcon name="grid" /> },
              { href: "/upload", label: t("Pibliye yon chante"), icon: <LineIcon name="upload" /> },
              { href: "/live/nouvo", label: t("Fè yon live"), icon: <LineIcon name="live" /> },
              { href: "/manm", label: t("Vin manm afilye"), icon: <LineIcon name="star" /> },
            ]}
          />

          {/* Newsletter + estati koneksyon */}
          <div className="col-span-2 lg:col-span-1">
            <p className="text-sm font-bold text-white">Newsletter</p>
            <div className="mt-4">
              <p className="text-sm font-semibold text-white">{t("Pa rate okenn nouvo mizik")}</p>
              <p className="mt-2 text-sm text-zinc-400">{t("Nouvo chante ak nouvèl UpMizik dirèkteman nan imèl ou.")}</p>
              <div className="mt-4">
                <NewsletterForm />
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 rounded-lg bg-zinc-900 px-4 py-3">
              {user ? (
                <>
                  <span className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                    <span className="relative flex h-2.5 w-2.5">

                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    </span>
                    {t("Anliy")}
                  </span>
                  <span className="min-w-0 truncate text-sm text-zinc-300">{profile?.display_name ?? user.email}</span>
                  <Link href={isArtist ? "/dashboard" : "/pwofil"} className="ml-auto text-xs font-semibold text-zinc-300 hover:text-white">
                    {isArtist ? t("Espas atis") : t("Pwofil")}
                  </Link>
                </>
              ) : (
                <>
                  <span className="flex items-center gap-2 text-sm font-medium text-zinc-400">
                    <span className="h-2.5 w-2.5 rounded-full bg-zinc-600" />
                    {t("Ou pa konekte")}
                  </span>
                  <Link href="/konekte" className="ml-auto rounded-full px-3.5 py-1.5 text-xs font-semibold text-zinc-300 transition hover:text-white">
                    {t("Konekte")}
                  </Link>
                  <Link href="/enskri" className="btn-primary rounded-full px-3.5 py-1.5 text-xs transition">
                    {t("Enskri")}
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Dènye liy lan */}
      <div className="relative border-t border-zinc-800/80">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-4 py-6 text-sm text-zinc-500 sm:flex-row">
          <p className="flex items-center gap-2">
            © {year} UpMizik · <span className="text-zinc-400">{t("Fèt an Ayiti")}</span>
          </p>
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            <LangSwitcher />
            <Link href="/ed" className="text-xs text-zinc-400 transition hover:text-white">
              {t("Èd")}
            </Link>
            <Link href="/konfidansyalite" className="text-xs text-zinc-400 transition hover:text-white">
              {t("Konfidansyalite")}
            </Link>
            <Link href="/kondisyon" className="text-xs text-zinc-400 transition hover:text-white">
              {t("Kondisyon")}
            </Link>
            <span className="text-xs text-zinc-500">MonCash · NatCash</span>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 transition hover:text-white"
            >
              <LineIcon name="mail" /> {CONTACT_EMAIL}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
