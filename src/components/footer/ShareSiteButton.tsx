"use client";

import { useState } from "react";
import { shareLink } from "@/lib/share";
import { siteShareText } from "@/lib/shareMessages";
import { LineIcon } from "@/components/LineIcon";
import { useT } from "@/components/LangProvider";

// Flèch "Pataje UpMizik": voye lyen sit la (ak yon ti mesaj ki fè moun anvi vizite) sou WhatsApp, Facebook...
export function ShareSiteButton() {
  const { t } = useT();
  const [copied, setCopied] = useState(false);

  async function share() {
    if ((await shareLink("/", t("UpMizik: mizik 100% ayisyen"), siteShareText())) === "copied") {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      aria-label={t("Pataje UpMizik ak zanmi w")}
      title={copied ? t("Mesaj ak lyen an kopye!") : t("Pataje UpMizik ak zanmi w")}
      className="flex h-10 w-10 items-center justify-center rounded-full bg-zinc-800 text-white transition hover:bg-zinc-700"
    >
      <LineIcon name={copied ? "check" : "share"} className="h-[18px] w-[18px]" />
    </button>
  );
}
