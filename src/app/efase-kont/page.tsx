import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import { DeleteAccountForm } from "@/components/profile/DeleteAccountForm";

// Paj piblik (Google Play mande yon lyen pou moun ka efase kont yo, menm san app la)
export const metadata: Metadata = { title: "Efase kont ou | UpMizik", alternates: { canonical: "/efase-kont" } };
export const dynamic = "force-dynamic";

export default async function DeleteAccountPage(props: { searchParams: Promise<{ fini?: string }> }) {
  const { fini } = await props.searchParams;
  const t = await getT();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (fini) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <h1 className="text-2xl font-bold text-white">{t("Kont ou efase")}</h1>
        <p className="mt-3 text-zinc-300">{t("Nou efase enfòmasyon pèsonèl ou yo, epi nou dekonekte w sou tout aparèy yo. Mèsi paske w te itilize UpMizik.")}</p>
        <Link href="/" className="mt-6 inline-block rounded-xl bg-zinc-800 px-4 py-2 text-white hover:bg-zinc-700">
          {t("Tounen sou paj akèy la")}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <h1 className="text-2xl font-bold text-white">{t("Efase kont ou")}</h1>
      <p className="mt-3 text-zinc-300">{t("Ou ka efase kont UpMizik ou nenpòt ki lè. Ou pa ka anile sa apre.")}</p>

      <h2 className="mt-8 font-semibold text-white">{t("Sa nou efase")}</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-300">
        <li>{t("Non ou, foto ou, bio ou ak lyen ou yo")}</li>
        <li>{t("Kòmantè ou, like ou yo, atis ou swiv yo ak mesaj ou nan live yo")}</li>
        <li>{t("Notifikasyon ou yo ak koneksyon Google ou")}</li>
        <li>{t("Si w se atis: chante ou yo p ap parèt sou sit la ankò")}</li>
      </ul>

      <h2 className="mt-6 font-semibold text-white">{t("Sa nou kenbe, san non ou")}</h2>
      <p className="mt-2 text-sm text-zinc-300">
        {t("Dosye lajan yo (achte, kado, stream peye, retrè) rete pou kontablite, epi pou atis yo pa pèdi lajan yo te touche. Yo pa lye ak non ou ankò. Kredi ki rete sou kont ou yo pèdi.")}
      </p>
      <p className="mt-2 text-sm text-zinc-400">
        {t("Atis: si w gen yon retrè k ap tann oswa $1 oswa plis ki poko retire, fè retrè a anvan.")}
      </p>

      <div className="mt-8 rounded-2xl border border-red-500/30 bg-red-500/5 p-5">
        {user ? (
          <DeleteAccountForm />
        ) : (
          <div className="space-y-3 text-sm text-zinc-300">
            <p>{t("Konekte nan kont ou, epi tounen sou paj sa a pou efase l.")}</p>
            <Link href="/konekte" className="inline-block rounded-xl bg-zinc-800 px-4 py-2 font-semibold text-white hover:bg-zinc-700">
              {t("Konekte")}
            </Link>
          </div>
        )}
      </div>

      <p className="mt-6 text-xs text-zinc-500">
        {t("Ou gen yon pwoblèm? Gade")}{" "}
        <Link href="/konfidansyalite" className="underline hover:text-zinc-300">{t("Règ konfidansyalite")}</Link>.
      </p>
    </div>
  );
}
