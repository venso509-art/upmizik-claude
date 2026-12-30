"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { requestPasswordReset, resetPasswordWithCode, verifyResetCode } from "@/app/auth/actions";
import { PasswordField } from "@/components/auth/PasswordField";
import { Field, FormMessage, inputClass } from "./ui";
import { Rich } from "@/components/Rich";
import { useT } from "@/components/LangProvider";

export type ResetStep = "request" | "code";
type Step = ResetStep | "password" | "done";

const buttonClass =
  "w-full rounded-lg btn-primary px-4 py-3 font-semibold transition disabled:cursor-not-allowed disabled:opacity-60";

// "Mwen bliye modpas mwen" an 3 etap:
// 1. moun nan mande yon kòd: pa imèl (otomatik, bay imèl kont lan sèlman) oswa sou WhatsApp (admin nan voye l)
// 2. li mete kòd 6 chif la
// 3. li chwazi yon nouvo modpas epi li konekte touswit
export function PasswordReset({ initialEmail, initialStep, onBack }: { initialEmail: string; initialStep: ResetStep; onBack: () => void }) {
  const { t } = useT();
  const router = useRouter();
  const [step, setStep] = useState<Step>(initialStep);
  const [email, setEmail] = useState(initialEmail);
  const [kind, setKind] = useState<"whatsapp" | "email">("email");
  const [contact, setContact] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string>();
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [pending, startTransition] = useTransition();

  function run(task: () => Promise<void>) {
    setError(undefined);
    startTransition(task);
  }

  function submitRequest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    run(async () => {
      const res = await requestPasswordReset(fd);
      if (res.error) return setError(res.error);
      setSentTo(kind === "whatsapp" ? `WhatsApp ${contact}` : email);
      setStep("code");
    });
  }

  // Bouton "Kole kòd la": li kòd la nan sa moun nan te kopye nan imèl la (egz: "Kòd ou: 123456")
  async function pasteCode() {
    setError(undefined);
    try {
      const text = await navigator.clipboard.readText();
      const found = text.match(/\d{6}/) ?? text.replace(/\D/g, "").match(/^\d{6}$/);
      if (found) setCode(found[0]);
      else setError(t("Nou pa jwenn kòd 6 chif la nan sa w kopye a. Kopye kòd la nan imèl la epi eseye ankò."));
    } catch {
      setError(t("Telefòn nan pa kite n li sa w kopye a. Kenbe dwèt ou sou kare kòd la epi chwazi « Coller »."));
    }
  }

  function submitCode(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    run(async () => {
      const res = await verifyResetCode(email, code);
      if (res.error) return setError(res.error);
      setStep("password");
    });
  }

  function submitPassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("email", email);
    fd.set("code", code);
    run(async () => {
      const res = await resetPasswordWithCode(fd);
      if (res.error) return setError(res.error);
      if (res.role) {
        router.push(res.role === "artist" ? "/dashboard" : "/");
        router.refresh();
        return;
      }
      setMessage(res.message ?? t("Modpas ou chanje. Ou ka konekte kounye a."));
      setStep("done");
    });
  }

  const back = (
    <button type="button" onClick={onBack} className="w-full text-center text-sm text-zinc-400 transition hover:text-white">
      {t("← Retounen nan Konekte")}
    </button>
  );

  if (step === "done") {
    return (
      <div className="space-y-5">
        <FormMessage message={message} />
        {back}
      </div>
    );
  }

  if (step === "request") {
    return (
      <form onSubmit={submitRequest} className="space-y-5">
        <div className="rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 p-4 text-sm text-fuchsia-100">
          <Rich text={t("<b>Chanje modpas ou.</b> N ap voye yon <b>kòd 6 chif</b> ba ou pa imèl, touswit. Ak kòd la, w ap ka chwazi yon nouvo modpas.")} />
        </div>

        <Field label={t("Imèl kont ou")}>
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("ou@egzanp.com")}
            className={inputClass}
          />
        </Field>

        <div>
          <p className="mb-2 text-sm font-medium text-zinc-300">{t("Ki kote pou n voye kòd la?")}</p>
          <div className="grid grid-cols-2 gap-2">
            {(["whatsapp", "email"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  setContact("");
                }}
                className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${
                  kind === k ? "border-fuchsia-500 bg-fuchsia-500/15 text-white" : "border-zinc-800 text-zinc-400 hover:border-zinc-600"
                }`}
              >
                {k === "whatsapp" ? t("WhatsApp") : t("Imèl")}
              </button>
            ))}
          </div>
          <input type="hidden" name="contact_kind" value={kind} />
          {kind === "email" ? (
            <p className="mt-2 text-xs text-zinc-400">{t("Kòd la ap rive otomatikman nan imèl kont ou an, nan kèk segonn. Gade nan spam yo tou.")}</p>
          ) : (
            <>
              <input
                name="contact"
                type="tel"
                required
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="+509 3412 3456"
                className={`${inputClass} mt-2`}
              />
              <p className="mt-2 text-xs text-zinc-400">{t("Pou moun ki pa ka louvri imèl yo ankò: ekip UpMizik la ap voye kòd la sou WhatsApp.")}</p>
            </>
          )}
        </div>

        <FormMessage error={error} />
        <button type="submit" disabled={pending} className={buttonClass}>
          {pending ? t("Ap voye...") : t("Voye demann lan")}
        </button>
        <button type="button" onClick={() => setStep("code")} className="w-full text-center text-sm font-medium text-fuchsia-400 hover:text-fuchsia-300">
          {t("Mwen gen yon kòd deja")}
        </button>
        {back}
      </form>
    );
  }

  if (step === "code") {
    return (
      <form onSubmit={submitCode} className="space-y-5">
        {sentTo && kind === "email" ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-100">
            <Rich text={t("<b>Kòd la sou wout!</b> Nou voye l nan {to}. Gade nan bwat imèl ou (ak spam yo), kopye kòd la epi mete l isit la.", { to: sentTo })} />
          </div>
        ) : sentTo ? (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-100">
            <Rich text={t("<b>Demann ou an rive!</b> Ekip UpMizik la ap voye kòd la ba ou sou {to}. Lè w resevwa l, kopye l epi mete l isit la.", { to: sentTo })} />
            <br />
            <span className="text-emerald-200/80">{t("Ou ka fèmen paj la: lè w tounen pou w konekte ak imèl sa a, espas kòd la ap parèt.")}</span>
          </div>
        ) : (
          <div className="rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 p-4 text-sm text-fuchsia-100">
            {t("Mete kòd 6 chif ou resevwa a.")}
          </div>
        )}

        <Field label={t("Imèl kont ou")}>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("ou@egzanp.com")}
            className={inputClass}
          />
        </Field>
        <Field label={t("Kòd la (6 chif)")}>
          <div className="flex gap-2">
            <input
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="123456"
              className={`${inputClass} min-w-0 flex-1 text-center font-mono text-2xl tracking-[0.5em]`}
            />
            <button
              type="button"
              onClick={pasteCode}
              className="shrink-0 rounded-lg border border-zinc-700 px-3 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:text-white"
            >
              {t("Kole kòd la")}
            </button>
          </div>
        </Field>

        <FormMessage error={error} />
        <button type="submit" disabled={pending || code.length !== 6} className={buttonClass}>
          {pending ? t("Ap verifye...") : t("Verifye kòd la")}
        </button>
        <button type="button" onClick={() => setStep("request")} className="w-full text-center text-sm font-medium text-fuchsia-400 hover:text-fuchsia-300">
          {t("Mande yon nouvo kòd")}
        </button>
        {back}
      </form>
    );
  }

  return (
    <form onSubmit={submitPassword} className="space-y-5">
      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-100">
        <Rich text={t("<b>Kòd la bon!</b> Chwazi yon nouvo modpas pou {email}.", { email })} />
      </div>
      <Field label={t("Nouvo modpas")}>
        <PasswordField name="password" autoComplete="new-password" showStrength />
      </Field>
      <Field label={t("Mete l ankò")}>
        <PasswordField name="password_confirm" autoComplete="new-password" />
      </Field>
      <FormMessage error={error} />
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? t("Ap chanje...") : t("Chanje modpas mwen epi konekte")}
      </button>
      {back}
    </form>
  );
}
