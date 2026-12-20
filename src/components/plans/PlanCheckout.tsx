"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Portal } from "@/components/Portal";
import { useT } from "@/components/LangProvider";
import { useSettings } from "@/components/SettingsProvider";
import { AccountName, AccountNameHint } from "@/components/payment/AccountName";
import { ProofCropButton } from "@/components/media/ProofCropButton";
import { FormMessage, inputClass } from "@/components/auth/ui";
import { LineIcon } from "@/components/LineIcon";
import { requestPlan } from "@/app/plan/actions";
import { DONATION_METHODS, formatHTG, type DonationMethod } from "@/lib/donations";
import { methodNumber } from "@/lib/settings";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, fileExtension } from "@/lib/upload";
import { usd, type PlanQuote } from "@/lib/plans";

// Fenèt peman yon plan: 1) rezime + MonCash/NatCash  2) foto prèv  3) mèsi
export function PlanCheckout({ quote, title, onClose }: { quote: PlanQuote; title: string; onClose: () => void }) {
  const { t } = useT();
  const settings = useSettings();
  const router = useRouter();
  const [step, setStep] = useState<"pay" | "proof" | "done">("pay");
  const [method, setMethod] = useState<DonationMethod>("moncash");
  const [proof, setProof] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [ref, setRef] = useState("");
  const [error, setError] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const number = methodNumber(settings, method);

  useEffect(() => {
    if (!proof) return setPreview(null);
    const url = URL.createObjectURL(proof);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [proof]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !pending && close();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  function pick(file?: File) {
    if (!file) return;
    if (!IMAGE_TYPES[fileExtension(file)]) return setError("Prèv la dwe yon foto JPG, PNG oswa WebP.");
    if (file.size > MAX_IMAGE_BYTES) return setError("Foto a twò gwo. Maksimòm: 5 MB.");
    setError(undefined);
    setProof(file);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(number.replace(/\s/g, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  function submit() {
    if (!proof) return setError("Ajoute foto prèv peman an.");
    const fd = new FormData();
    fd.set("plan", quote.code);
    fd.set("method", method);
    fd.set("transaction_ref", ref);
    fd.set("proof", proof);
    start(async () => {
      const res = await requestPlan(fd);
      if (res.error) return setError(res.error);
      setStep("done");
    });
  }

  function close() {
    if (pending) return;
    onClose();
    if (step === "done") router.refresh();
  }

  const period = quote.months === 1 ? t("1 mwa") : t("{n} mwa", { n: quote.months });

  return (
    <Portal>
      <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 sm:items-center sm:p-4" onClick={close}>
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="checkout-title"
          className="max-h-[94vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-zinc-900 sm:rounded-2xl"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-start justify-between gap-4 border-b border-zinc-800 p-5">
            <div>
              <p className="text-sm text-zinc-400">{step === "done" ? t("Peman voye") : t("Peman")}</p>
              <h2 id="checkout-title" className="mt-0.5 text-xl font-bold text-white">
                {title} · {period}
              </h2>
            </div>
            <button
              type="button"
              onClick={close}
              disabled={pending}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-white"
              aria-label={t("Fèmen")}
            >
              ✕
            </button>
          </div>

          <div className="space-y-5 p-5">
            {step !== "done" && (
              <div className="rounded-xl bg-zinc-950 p-4">
                {quote.discount_percent > 0 && (
                  <div className="flex justify-between text-sm text-zinc-500">
                    <span>{t("Pri nòmal")}</span>
                    <span className="line-through tabular-nums">{usd(quote.list_price_usd)}</span>
                  </div>
                )}
                {quote.discount_percent > 0 && (
                  <div className="mt-1 flex justify-between text-sm text-emerald-300">
                    <span>{t("Rabè {n}%", { n: quote.discount_percent })}</span>
                    <span className="tabular-nums">−{usd(quote.savings_usd)}</span>
                  </div>
                )}
                <div className={`flex items-baseline justify-between ${quote.discount_percent > 0 ? "mt-3 border-t border-zinc-800 pt-3" : ""}`}>
                  <span className="font-semibold text-white">{t("Total")}</span>
                  <span className="text-2xl font-bold tabular-nums text-white">{usd(quote.amount_usd)}</span>
                </div>
                <p className="mt-1 text-right text-sm tabular-nums text-zinc-400">= {formatHTG(quote.amount_htg)}</p>
                {quote.grants_verified_badge && (
                  <p className="mt-3 flex items-center gap-2 text-sm text-zinc-300">
                    <LineIcon name="check" className="h-4 w-4 text-citron-400" /> {t("Badj verifye a enkli")}
                  </p>
                )}
              </div>
            )}

            {step === "pay" && (
              <>
                <div>
                  <p className="mb-2 text-sm font-semibold text-white">{t("Mwayen peman")}</p>
                  <div className="grid grid-cols-2 gap-2" role="radiogroup">
                    {(Object.keys(DONATION_METHODS) as DonationMethod[]).map((key) => (
                      <button
                        key={key}
                        type="button"
                        role="radio"
                        aria-checked={method === key}
                        onClick={() => setMethod(key)}
                        className={`rounded-xl border-2 px-4 py-3 text-left transition ${method === key ? "border-citron-400 bg-zinc-800" : "border-zinc-800 hover:border-zinc-600"}`}
                      >
                        <span className="block font-semibold text-white">{DONATION_METHODS[key].label}</span>
                        <span className="block text-sm tabular-nums text-zinc-400">{methodNumber(settings, key)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="text-sm text-zinc-300">
                  <p>{t("Voye {amount} sou {method} nan nimewo sa a:", { amount: formatHTG(quote.amount_htg), method: DONATION_METHODS[method].label })}</p>
                  <div className="mt-2 flex items-center justify-between gap-3 rounded-xl bg-zinc-950 px-4 py-3">
                    <span className="text-2xl font-bold tracking-wider tabular-nums text-white">{number}</span>
                    <button type="button" onClick={copy} className="rounded-full bg-zinc-800 px-3 py-1.5 text-sm text-zinc-200 hover:bg-zinc-700">
                      {copied ? t("Kopye") : t("Kopye nimewo a")}
                    </button>
                  </div>
                  <div className="mt-2 space-y-1">
                    <AccountName />
                    <AccountNameHint />
                  </div>
                </div>

                <button type="button" onClick={() => setStep("proof")} className="btn-primary w-full rounded-full px-4 py-3">
                  {t("Mwen voye l, kontinye")}
                </button>
              </>
            )}

            {step === "proof" && (
              <>
                <label
                  className={`flex min-h-[9rem] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-zinc-700 bg-zinc-950 text-center transition hover:border-zinc-500 ${
                    pending ? "pointer-events-none opacity-60" : ""
                  }`}
                >
                  {preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={preview} alt={t("Prèv peman")} className="max-h-56 w-full object-contain" />
                  ) : (
                    <>
                      <LineIcon name="upload" className="h-7 w-7 text-zinc-500" />
                      <span className="mt-2 text-sm text-zinc-300">{t("Foto ekran konfimasyon peman an")}</span>
                      <span className="text-xs text-zinc-500">{t("JPG, PNG, WebP · Maks 5 MB")}</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    className="sr-only"
                    onChange={(e) => {
                      pick(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                </label>
                {proof && <ProofCropButton file={proof} onChange={setProof} disabled={pending} />}
                <input
                  value={ref}
                  onChange={(e) => setRef(e.target.value)}
                  maxLength={60}
                  disabled={pending}
                  placeholder={t("Nimewo tranzaksyon an (opsyonèl)")}
                  className={inputClass}
                />
                <FormMessage error={error} />
                <div className="flex gap-2">
                  <button type="button" onClick={() => setStep("pay")} disabled={pending} className="rounded-full px-4 py-3 text-sm text-zinc-400 hover:text-white">
                    {t("← Retounen")}
                  </button>
                  <button type="button" onClick={submit} disabled={pending} className="btn-primary flex-1 rounded-full px-4 py-3 disabled:opacity-60">
                    {pending ? t("Ap voye…") : t("Voye peman an")}
                  </button>
                </div>
              </>
            )}

            {step === "done" && (
              <>
                <p className="text-zinc-300">{t("Mèsi. Ekip UpMizik la ap verifye peman an. Plan ou ap aktive depi yo valide l, epi w ap resevwa yon notifikasyon.")}</p>
                <button type="button" onClick={close} className="btn-primary w-full rounded-full px-4 py-3">
                  {t("Dakò")}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Portal>
  );
}
