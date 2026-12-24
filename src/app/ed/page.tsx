import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";
import { AssistantChat } from "@/components/assistant/AssistantChat";

// Help page: AI assistant that answers questions about how UpMizik works
export const metadata: Metadata = {
  title: "Èd | UpMizik",
  description: "Poze kesyon sou kijan UpMizik mache: kont, atis, don, konkou, retrè.",
  alternates: { canonical: "/ed" },
};

export default async function HelpPage() {
  const t = await getT();
  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <h1 className="text-2xl font-bold text-white sm:text-3xl">{t("Èd")}</h1>
      <p className="mt-2 text-zinc-400">{t("Poze kesyon ou sou kijan UpMizik mache: kont, plan atis, don, konkou, retrè.")}</p>
      <div className="mt-8">
        <AssistantChat />
      </div>
    </div>
  );
}
