import Link from "next/link";
import { getT } from "@/lib/i18n/server";

// Mesaj pou atis ki poko apwouve oswa ki bloke
export async function AccountStatusNotice({ status }: { status: "pending" | "blocked" }) {
  const t = await getT();
  if (status === "blocked") {
    return (
      <div className="flex gap-4 rounded-2xl border border-red-900/60 bg-red-950/40 p-5">
        <span className="text-3xl">🚫</span>
        <div>
          <p className="font-bold text-red-200">{t("Kont ou bloke")}</p>
          <p className="mt-1 text-sm text-red-200/80">
            {t("Ou pa ka pibliye mizik pou kounye a. Si w panse se yon erè, kontakte ekip UpMizik la.")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-4 rounded-2xl border border-amber-800/60 bg-amber-950/40 p-5">
      <span className="text-3xl">⏳</span>
      <div>
        <p className="font-bold text-amber-200">{t("Kont ou ap tann validasyon admin")}</p>
        <p className="mt-1 text-sm text-amber-200/80">
          {t("Pou aktive kont atis ou, peye plan Starter la (premye ane) epi voye prèv la. Lè ekip UpMizik la apwouve l, w ap ka pibliye mizik ou.")}
        </p>
        <Link href="/dashboard" className="mt-3 inline-block text-sm font-semibold text-amber-100 underline hover:text-white">
          {t("Peye plan Starter la sou dashboard ou")}
        </Link>
      </div>
    </div>
  );
}
