"use client";

import { useState } from "react";
import { LocationSelect } from "@/components/LocationSelect";
import { ArtistSignupModal } from "@/components/registration/ArtistSignupModal";
import { Field, FormMessage, SubmitButton, inputClass } from "@/components/auth/ui";
import { SignupPlanPicker, type SignupPlan } from "@/components/plans/SignupPlanPicker";
import { artistPlanFrom, type PlanQuote } from "@/lib/plans";
import { ReferralField } from "@/components/auth/ReferralField";
import { useT } from "@/components/LangProvider";

const pinClass = `${inputClass} tracking-[0.5em]`;

// Koutè → atis: rès kondisyon yo (non atis, telefòn, zòn, PIN), epi pop-up règ + peman an (menm jan ak enskripsyon atis la)
export function BecomeArtistForm({ name, location, quotes, initialPlan = "artist_starter", referral = "" }: { name: string; location: string | null; quotes: Record<string, PlanQuote>; initialPlan?: SignupPlan; referral?: string }) {
  const { t } = useT();
  const [plan, setPlan] = useState<SignupPlan>(artistPlanFrom(initialPlan));
  const quote = quotes[artistPlanFrom(plan)];
  const [info, setInfo] = useState<FormData | null>(null);
  const [error, setError] = useState<string>();

  function next(fd: FormData) {
    const pin = String(fd.get("pin") ?? "");
    if (String(fd.get("display_name") ?? "").trim().length < 2) return setError("Mete non atis ou.");
    if (String(fd.get("phone") ?? "").replace(/\D/g, "").length < 8) return setError("Mete yon nimewo telefòn/WhatsApp valid.");
    if (!/^\d{4,6}$/.test(pin)) return setError("PIN nan dwe gen 4 a 6 chif.");
    if (pin !== fd.get("pin_confirm")) return setError("2 PIN yo pa menm.");
    setError(undefined);
    setInfo(fd);
  }

  return (
    <>
      <form action={next} className="space-y-5">
        <SignupPlanPicker quotes={quotes} value={plan} onChange={setPlan} withListener={false} />
        <Field label={t("Non atis ou (jan fanatik yo ap wè l)")}>
          <input name="display_name" required maxLength={80} defaultValue={name} className={inputClass} />
        </Field>
        <Field label={t("Telefòn / WhatsApp")}>
          <input name="phone" type="tel" required autoComplete="tel" placeholder={t("Egz: +509 3412 3456")} className={inputClass} />
        </Field>
        <Field label={t("Zòn ou (l ap parèt sou paj atis ou)")}>
          <LocationSelect required defaultValue={location} />
        </Field>
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
          <p className="text-sm font-semibold text-white">{t("PIN retrè")}</p>
          <p className="mt-0.5 text-xs text-zinc-500">{t("4 a 6 chif. W ap bezwen l pou konfime chak fwa w retire lajan. Pa pataje l ak pèsonn.")}</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <input name="pin" type="password" inputMode="numeric" autoComplete="off" required pattern="\d{4,6}" maxLength={6} placeholder={t("PIN")} aria-label={t("PIN")} className={pinClass} />
            <input
              name="pin_confirm"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              required
              pattern="\d{4,6}"
              maxLength={6}
              placeholder={t("Konfime")}
              aria-label={t("Konfime PIN nan")}
              className={pinClass}
            />
          </div>
        </div>
        {/* Pseudo manm afilye ki envite l la (lyen ?ref= la ranpli l otomatikman) */}
        <ReferralField initial={referral} />
        <FormMessage error={error} />
        <SubmitButton>{t("Kontinye")}</SubmitButton>
      </form>
      {info && quote && <ArtistSignupModal info={info} quote={quote} upgrade onClose={() => setInfo(null)} />}
    </>
  );
}
