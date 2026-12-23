"use client";

import { useState } from "react";
import { shareLink } from "@/lib/share";
import { LineIcon } from "@/components/LineIcon";
import { useT } from "@/components/LangProvider";

// "Pataje" anlè paj Artist Contest la: envite atis yo vin kreye kont yo anvan jou konkou a.
// Lyen an (?envit=atis) montre yon bwat "Kreye kont atis mwen" sou paj la.
export function ContestInviteButton({ startDate }: { startDate: string | null }) {
  const { t } = useT();
  const [copied, setCopied] = useState(false);

  async function share() {
    const text = [
      t("🎤 Atis, konkou sa a se pou ou!"),
      t("Ou antre GRATIS ak youn nan chante w yo, epi se fanatik ou yo ki sipòte w ak don."),
      t("🎯 Rive $50 an don: chante w la jwenn 2 jou Boost gratis."),
      t("🏆 Rive $100 an don: 7 jou Boost, epi ou kenbe 90 % sou don ou yo olye 85 % (+5 % pou ou)."),
      startDate
        ? t("Premye konkou a kòmanse {date}. Kreye kont atis ou kounye a pou w pare jou J 👇", { date: startDate })
        : t("Konkou mwa sa a deja kòmanse. Kreye kont atis ou epi antre 👇"),
    ].join("\n");
    if ((await shareLink("/artist-contest?envit=atis", t("Artist Contest UpMizik"), text)) === "copied") {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      aria-label={t("Pataje konkou a ak atis yo")}
      className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#FFD700] px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-[#ffe033] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFD700]"
    >
      <LineIcon name={copied ? "check" : "share"} className="h-4 w-4" />
      {copied ? t("Lyen an kopye!") : t("Pataje")}
    </button>
  );
}
