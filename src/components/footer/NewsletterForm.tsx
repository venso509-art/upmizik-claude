"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { subscribeNewsletter } from "@/app/newsletter/actions";
import { useT } from "@/components/LangProvider";

function SubscribeButton() {
  const { pending } = useFormStatus();
  const { t } = useT();
  return (
    <button
      type="submit"
      disabled={pending}
      className="btn-primary shrink-0 rounded-full px-4 py-2.5 text-sm transition disabled:opacity-60"
    >
      {pending ? "..." : t("Enskri")}
    </button>
  );
}

export function NewsletterForm() {
  const [state, formAction] = useActionState(subscribeNewsletter, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const { t } = useT();

  // Vide bwat la apre yon enskripsyon reyisi
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction}>
      <label htmlFor="newsletter-email" className="sr-only">
        {t("Imèl ou")}
      </label>
      <div className="flex gap-2">
        <input
          id="newsletter-email"
          name="email"
          type="email"
          required
          maxLength={200}
          autoComplete="email"
          placeholder={t("ou@egzanp.com")}
          className="min-w-0 flex-1 rounded-full border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 outline-none transition focus:border-zinc-500"
        />
        <SubscribeButton />
      </div>
      {state?.error && <p className="mt-2 text-xs text-red-300">{t(state.error)}</p>}
      {state?.ok && <p className="mt-2 text-xs text-emerald-300">{t("Mèsi. W ap resevwa nouvèl UpMizik yo.")}</p>}
    </form>
  );
}
