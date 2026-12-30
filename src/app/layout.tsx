import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/footer/Footer";
import { LangProvider } from "@/components/LangProvider";
import { getLang } from "@/lib/i18n/server";
import { SettingsProvider } from "@/components/SettingsProvider";
import { BottomNav } from "@/components/BottomNav";
import { contestPublished } from "@/lib/contestServer";
import { ListenerAuthPrompt } from "@/components/auth/ListenerAuthPrompt";
import { SplashScreen } from "@/components/SplashScreen";
import { NoZoom } from "@/components/NoZoom";
import { OfflineNotification } from "@/components/OfflineNotification";
import { InstallAppPrompt } from "@/components/InstallAppPrompt";
import { WhatsAppChannelPrompt } from "@/components/WhatsAppChannelPrompt";
import { SPLASH_HEAD_SCRIPT } from "@/lib/splash";
import { getSettings } from "@/lib/settings-server";
import { PlayerProvider } from "@/components/player/PlayerProvider";
import { PlayerBar } from "@/components/player/PlayerBar";
import { ServiceWorkerRegister } from "@/components/offline/ServiceWorkerRegister";
import { THEME_HEAD_SCRIPT } from "@/components/ThemeToggle";
import { BoostPopup } from "@/components/boost/BoostPopup";
import { PushPrompt } from "@/components/push/PushControls";
import { PageTransition, TopLoader } from "@/components/PageTransition";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "UpMizik",
  description: "Koute epi pataje mizik.",
  appleWebApp: { capable: true, title: "UpMizik", statusBarStyle: "black-translucent" },
  // Lyen relatif yo (egz: /og.jpg) vin lyen konplè pou WhatsApp, Facebook...
  metadataBase: new URL("https://upmizik.com"),
  // Imaj pa defo lè yon moun pataje nenpòt lyen sit la: logo UpMizik la
  openGraph: {
    siteName: "UpMizik",
    type: "website",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "UpMizik: Platfòm mizik 100% ayisyen" }],
  },
  twitter: { card: "summary_large_image", images: ["/og.jpg"] },
};

// viewportFit "cover": ba navigasyon anba a respekte zòn bouton iPhone yo
// Sit la toujou adapte ak lajè telefòn nan, e li pa ka zoume (demann Venso)
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#0E0E0E",
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Paramèt peman yo (to, nimewo MonCash/NatCash, frè...) pou tout konpozan navigatè yo
  const settings = await getSettings();
  // 🎄 Konkou Nwèl limen? (bouton Nwèl nan ba anba a)
  const contestOn = await contestPublished().catch(() => false);
  // Lang moun nan (Kreyòl / Français): chwa footer a, sinon lang navigatè a
  const lang = await getLang();

  return (
    // suppressHydrationWarning: script splash la ka ajoute yon klas sou <html> anvan React chaje
    <html lang={lang} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SPLASH_HEAD_SCRIPT }} />
        {/* Mòd light: aplike anvan paj la parèt (pa gen flash) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_HEAD_SCRIPT }} />
      </head>
      <body
        className={`${geistSans.variable} ${geistMono.variable} min-h-screen bg-zinc-950 text-zinc-100 antialiased`}
      >
        <SplashScreen />
        <NoZoom />
        <LangProvider lang={lang}>
        <SettingsProvider settings={settings}>
          <PlayerProvider>
            {/* Anvlòp kontni an: anpeche paj la glise sou kote, SAN touche ba fixed yo anba a */}
            <div className="up-page relative isolate lg:pl-[76px]">
              <Header />
              <main>
                {/* Paj la parèt dousman (fade + ti glisman) chak fwa w chanje paj */}
                <PageTransition>{children}</PageTransition>
              </main>
              <Footer />
            </div>
            {/* Ti ba jòn anlè a pandan pwochen paj la ap chaje */}
            <TopLoader />
            <PlayerBar />
            <BottomNav contest={contestOn} />
            <ListenerAuthPrompt />
            <OfflineNotification />
            <InstallAppPrompt />
            {/* 🔥 Vizitè: rekòmandasyon yon mizik/atis boosted apre 1 minit (yon fwa pa sesyon) */}
            <BoostPopup />
            {/* 🔔 Moun ki konekte: aktive notifikasyon sou telefòn (yon fwa, apre 25 s) */}
            <PushPrompt />
            {/* Vizitè yo: envitasyon pou antre nan chèn WhatsApp la (apre 20 s, pa janm ak yon lòt fenèt) */}
            <WhatsAppChannelPrompt />
            <ServiceWorkerRegister />
          </PlayerProvider>
        </SettingsProvider>
        </LangProvider>
      </body>
    </html>
  );
}
