"use client";

import { tk } from "@/lib/i18n/core";
import Link from "next/link";
import { useState } from "react";
import { useFormState } from "react-dom";
import { signup } from "@/app/auth/actions";
import { LocationSelect } from "@/components/LocationSelect";
import { PasswordField } from "@/components/auth/PasswordField";
import { passwordProblem } from "@/lib/password";
import { Field, FormMessage, SubmitButton, inputClass } from "./ui";
import { SignupPlanPicker, type SignupPlan } from "@/components/plans/SignupPlanPicker";
import type { PlanQuote } from "@/lib/plans";
import { ArtistSignupModal } from "@/components/registration/ArtistSignupModal";
import { ReferralField } from "./ReferralField";
import { GoogleButton, OrDivider } from "./GoogleButton";
import { useT } from "@/components/LangProvider";

const pinClass = `${inputClass} tracking-[0.5em]`;

export function SignupForm({ quotes, initialPlan = "listener", referral = "" }: { quotes: Record<string, PlanQuote>; initialPlan?: SignupPlan; referral?: string }) {
  const { t } = useT();
  const [state, formAction] = useFormState(signup, undefined);
  const [plan, setPlan] = useState<SignupPlan>(initialPlan);
  const role = plan === "listener" ? "listener" : "artist";
  const isArtist = role === "artist";
  const googleNext = (() => {
    if (!isArtist) return "/";
    const q = new URLSearchParams({ plan });
    if (referral) q.set("ref", referral);
    return `/vin-atis?${q}`;
  })();
  const [artistInfo, setArtistInfo] = useState<FormData | null>(null);
  const [localError, setLocalError] = useState<string>();

  // Atis: tcheke enfòmasyon yo, epi louvri pop-up règ + peman an (kont lan kreye nan pop-up a)
  function continueAsArtist(fd: FormData) {
    const pin = String(fd.get("pin") ?? "");
    const pwProblem = passwordProblem(String(fd.get("password") ?? ""));
    if (pwProblem) return setLocalError(pwProblem);
    if (String(fd.get("phone") ?? "").replace(/\D/g, "").length < 8) return setLocalError(tk("Mete yon nimewo telefòn/WhatsApp valid."));
    if (!/^\d{4,6}$/.test(pin)) return setLocalError(tk("PIN nan dwe gen 4 a 6 chif."));
    if (pin !== fd.get("pin_confirm")) return setLocalError(tk("2 PIN yo pa menm."));
    setLocalError(undefined);
    setArtistInfo(fd);
  }

  // Apre enskripsyon reyisi, montre sèlman mesaj "tcheke imèl ou"
  if (state?.message) return <FormMessage message={state.message} />;

  return (
    <>
      <form
        action={(fd) => {
          // Modpas fèb: di l touswit, ANVAN nou kontinye (koutè) oswa louvri etap peman an (atis)
          const pwProblem = passwordProblem(String(fd.get("password") ?? ""));
          if (pwProblem) return setLocalError(pwProblem);
          setLocalError(undefined);
          return isArtist ? continueAsArtist(fd) : formAction(fd);
        }}
        className="space-y-5"
      >
        <SignupPlanPicker quotes={quotes} value={plan} onChange={setPlan} />
        {/* Google: kont koutè touswit; yon atis fini rès enfòmasyon yo ak peman an sou /vin-atis */}
        <GoogleButton next={googleNext} />
        <OrDivider />
        <input type="hidden" name="role" value={role} />
        {isArtist && <input type="hidden" name="plan_code" value={plan} />}

        <Field label={isArtist ? t("Non atis ou") : t("Non")}>
          <input name="display_name" required maxLength={80} placeholder={t("Egz: Ti Jo")} className={inputClass} />
        </Field>
        {isArtist && (
          <Field label={t("Telefòn / WhatsApp")}>
            <input name="phone" type="tel" required autoComplete="tel" placeholder={t("Egz: +509 3412 3456")} className={inputClass} />
          </Field>
        )}
        {isArtist && (
          <Field label={t("Zòn ou (l ap parèt sou paj atis ou)")}>
            <LocationSelect required />
          </Field>
        )}
        {isArtist && <ReferralField initial={referral} />}
        <Field label={t("Imèl")}>
          <input name="email" type="email" required autoComplete="email" placeholder={t("ou@egzanp.com")} className={inputClass} />
        </Field>
        <Field label={t("Modpas (pou konekte)")}>
          <PasswordField placeholder={t("Egz: Konpa2026 (lèt ak chif)")} showStrength />
        </Field>

        {isArtist && (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
            <p className="text-sm font-semibold text-white">{t("PIN retrè")}</p>
            <p className="mt-0.5 text-xs text-zinc-500">{t("4 a 6 chif. W ap bezwen l pou konfime chak fwa w retire lajan. Pa pataje l ak pèsonn.")}</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <input
                name="pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                required
                pattern="\d{4,6}"
                maxLength={6}
                placeholder={t("PIN")}
                aria-label={t("PIN")}
                className={pinClass}
              />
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
        )}

        <FormMessage error={localError ?? state?.error} />
        <SubmitButton>{isArtist ? t("Kontinye →") : t("Kreye kont mwen")}</SubmitButton>

        <p className="text-center text-xs text-zinc-500">
          {t("Lè w kreye yon kont, ou dakò ak")}{" "}
          <Link href="/kondisyon" className="underline hover:text-zinc-300">{t("Kondisyon itilizasyon")}</Link>{" "}
          {t("ak")}{" "}
          <Link href="/konfidansyalite" className="underline hover:text-zinc-300">{t("Règ konfidansyalite")}</Link>.
        </p>

        <p className="text-center text-sm text-zinc-400">
          Ou gen yon kont deja?{" "}
          <Link href="/konekte" className="font-medium text-fuchsia-400 hover:text-fuchsia-300">
            {t("Konekte")}
          </Link>
        </p>
      </form>
      {artistInfo && plan !== "listener" && quotes[plan] && <ArtistSignupModal info={artistInfo} quote={quotes[plan]} onClose={() => setArtistInfo(null)} />}
    </>
  );
}
