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
import { formatUSD } from "@/lib/donations";
import { useSettings } from "@/components/SettingsProvider";
import { ArtistSignupModal } from "@/components/registration/ArtistSignupModal";
import { ReferralField } from "./ReferralField";
import { useT } from "@/components/LangProvider";

const roles = [
  { value: "listener", icon: "🎧", label: tk("Koutè"), hint: tk("Mwen vle koute mizik") },
  { value: "artist", icon: "🎤", label: tk("Atis"), hint: tk("Mwen vle pataje mizik mwen") },
] as const;

const pinClass = `${inputClass} tracking-[0.5em]`;

export function SignupForm({ initialRole = "listener", referral = "" }: { initialRole?: "listener" | "artist"; referral?: string }) {
  const { t } = useT();
  const [state, formAction] = useFormState(signup, undefined);
  const settings = useSettings();
  const [role, setRole] = useState<"listener" | "artist">(initialRole);
  const isArtist = role === "artist";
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
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-zinc-300">{t("Kisa w ye?")}</legend>
          <div className="grid grid-cols-2 gap-3">
            {roles.map((r) => (
              <label
                key={r.value}
                className="cursor-pointer rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-center transition hover:border-zinc-600 has-[:checked]:border-fuchsia-500 has-[:checked]:bg-fuchsia-500/10"
              >
                <input
                  type="radio"
                  name="role"
                  value={r.value}
                  checked={role === r.value}
                  onChange={() => setRole(r.value)}
                  className="sr-only"
                />
                <span className="block text-3xl">{r.icon}</span>
                <span className="mt-1 block font-semibold text-white">{t(r.label)}</span>
                <span className="block text-xs text-zinc-400">{t(r.hint)}</span>
                {r.value === "artist" && (
                  <span className="mt-1.5 block text-[11px] font-medium text-fuchsia-300">
                    Atis Starter: {formatUSD(settings.registrationFeeUsd)} / ane
                  </span>
                )}
              </label>
            ))}
          </div>
        </fieldset>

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

        <p className="text-center text-sm text-zinc-400">
          Ou gen yon kont deja?{" "}
          <Link href="/konekte" className="font-medium text-fuchsia-400 hover:text-fuchsia-300">
            {t("Konekte")}
          </Link>
        </p>
      </form>
      {artistInfo && <ArtistSignupModal info={artistInfo} onClose={() => setArtistInfo(null)} />}
    </>
  );
}
