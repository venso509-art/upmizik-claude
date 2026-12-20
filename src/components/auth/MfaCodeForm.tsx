"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { inputClass } from "./ui";
import { Rich } from "@/components/Rich";
import { useT } from "@/components/LangProvider";

// Etap 2 koneksyon an: tape kòd 6 chif aplikasyon Authenticator a
export function MfaCodeForm({ next }: { next: string }) {
  const { t } = useT();
  const router = useRouter();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void createClient()
      .auth.mfa.listFactors()
      .then(({ data, error: err }) => {
        if (err) return setError(t("Nou pa ka chaje 2FA ou. Rechaje paj la."));
        const f = data?.totp[0];
        if (f) setFactorId(f.id);
        else router.replace(next); // pa gen 2FA aktive: pa bezwen kòd
      });
  }, [next, router, t]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId || code.length !== 6) return;
    setBusy(true);
    setError(null);
    const { error: err } = await createClient().auth.mfa.challengeAndVerify({ factorId, code });
    if (err) {
      setBusy(false);
      setCode("");
      setError(t("Kòd la pa bon oswa li ekspire. Tape kòd ki parèt kounye a nan aplikasyon an."));
      return;
    }
    router.replace(next);
    router.refresh();
  }

  async function signOut() {
    await createClient().auth.signOut();
    router.replace("/konekte");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <p className="text-sm text-zinc-400">
        <Rich boldClass="text-zinc-200" text={t("Louvri aplikasyon <b>Authenticator</b> ou an sou telefòn ou, chèche liy <b>UpMizik</b> la, epi tape kòd 6 chif la.")} />
      </p>
      <input
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus
        placeholder="000000"
        aria-label={t("Kòd 6 chif")}
        className={`${inputClass} text-center font-mono text-2xl tracking-[0.5em]`}
      />
      {error && <p className="rounded-lg border border-red-900/60 bg-red-950/40 px-3 py-2 text-sm text-red-200">{error}</p>}
      <button type="submit" disabled={!factorId || code.length !== 6 || busy} className="btn-primary w-full rounded-lg py-3 font-semibold disabled:opacity-50">
        {busy ? t("Verifikasyon…") : t("Verifye")}
      </button>
      <button type="button" onClick={signOut} className="w-full text-sm text-zinc-500 hover:text-zinc-300">
        {t("Dekonekte")}
      </button>
    </form>
  );
}
