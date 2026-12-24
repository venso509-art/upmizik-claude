"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/components/LangProvider";
import { tk } from "@/lib/i18n/core";
import { CONTACT_EMAIL, WHATSAPP_URL } from "@/lib/site";

type Turn = { role: "user" | "assistant"; content: string };

const SUGGESTIONS = [
  tk("Kijan pou m vin atis sou UpMizik?"),
  tk("Kijan pou m sipòte yon atis ak yon don?"),
  tk("Kijan konkou atis la mache?"),
  tk("Kilè m ka retire kòb mwen?"),
  tk("Kisa Atis Pro bay plis pase Starter?"),
];

const ERRORS: Record<string, string> = {
  limit_visitor: tk("Ou rive nan limit kesyon pou jodi a. Konekte pou w ka poze plis, oswa tounen demen."),
  limit_user: tk("Ou rive nan limit kesyon pou jodi a. Tounen demen, oswa ekri ekip la sou WhatsApp."),
  unavailable: tk("Asistan an pa disponib kounye a. Ekri ekip la sou WhatsApp."),
  busy: tk("Asistan an twò okipe kounye a. Eseye ankò nan yon ti moman."),
  refusal: tk("Mwen pa ka reponn kesyon sa a. Ekri ekip la sou WhatsApp pou plis èd."),
  failed: tk("Repons lan pa rive. Tcheke entènèt ou epi eseye ankò."),
};

// Turns "upmizik.com/plan" in an answer into an internal link
function AnswerText({ text }: { text: string }) {
  const parts = text.split(/((?:https?:\/\/)?(?:www\.)?upmizik\.com(?:\/[\w\-/?=&@.%]*)?)/gi);
  return (
    <>
      {parts.map((part, i) => {
        const m = /^(?:https?:\/\/)?(?:www\.)?upmizik\.com(\/[\w\-/?=&@.%]*)?$/i.exec(part);
        if (!m) return <span key={i}>{part}</span>;
        const path = (m[1] ?? "/").replace(/[.,]+$/, "");
        const trail = (m[1] ?? "").slice(path.length);
        return (
          <span key={i}>
            <Link href={path} className="font-medium text-citron-400 underline underline-offset-2 hover:text-citron-300">
              upmizik.com{path === "/" ? "" : path}
            </Link>
            {trail}
          </span>
        );
      })}
    </>
  );
}

export function AssistantChat() {
  const { t, lang } = useT();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (turns.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, pending]);

  async function ask(question: string) {
    const q = question.trim().slice(0, 600);
    if (!q || pending) return;
    const next: Turn[] = [...turns, { role: "user", content: q }];
    setTurns(next);
    setInput("");
    setError(null);
    setPending(true);
    try {
      const res = await fetch("/api/ed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-10), lang }),
      });
      const data = (await res.json().catch(() => ({}))) as { answer?: string; error?: string; loggedIn?: boolean };
      if (data.answer) {
        setTurns([...next, { role: "assistant", content: data.answer }]);
      } else {
        const key = data.error === "limit" ? (data.loggedIn ? "limit_user" : "limit_visitor") : (data.error ?? "failed");
        setError(ERRORS[key] ?? ERRORS.failed);
        // Keep the question in the box so it can be sent again
        setTurns(turns);
        setInput(q);
      }
    } catch {
      setError(ERRORS.failed);
      setTurns(turns);
      setInput(q);
    } finally {
      setPending(false);
      inputRef.current?.focus();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {turns.length === 0 && (
        <div>
          <p className="text-sm text-zinc-400">{t("Kèk kesyon moun poze souvan:")}</p>
          <ul className="mt-3 divide-y divide-zinc-800 overflow-hidden rounded-xl border border-zinc-800">
            {SUGGESTIONS.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => ask(t(s))}
                  className="w-full px-4 py-3 text-left text-zinc-200 transition hover:bg-zinc-900 focus-visible:bg-zinc-900 focus-visible:outline-none"
                >
                  {t(s)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {turns.length > 0 && (
        <div className="flex flex-col gap-4" aria-live="polite">
          {turns.map((turn, i) =>
            turn.role === "user" ? (
              <p key={i} className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-zinc-800 px-4 py-2.5 text-white">
                {turn.content}
              </p>
            ) : (
              <div key={i} className="max-w-[92%] whitespace-pre-wrap leading-relaxed text-zinc-200">
                <AnswerText text={turn.content} />
              </div>
            ),
          )}
          {pending && (
            <p className="text-sm text-zinc-500" role="status">
              {t("Asistan an ap chèche repons lan…")}
            </p>
          )}
          <div ref={endRef} />
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl border border-zinc-700 bg-zinc-900 p-3 text-sm text-zinc-200">
          {t(error)}{" "}
          <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="font-medium text-citron-400 underline underline-offset-2">
            WhatsApp
          </a>
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
        className="flex items-end gap-2"
      >
        <label htmlFor="ed-question" className="sr-only">
          {t("Kesyon ou")}
        </label>
        <textarea
          id="ed-question"
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              ask(input);
            }
          }}
          rows={2}
          maxLength={600}
          placeholder={t("Ekri kesyon ou isit la…")}
          className="min-h-[3rem] flex-1 resize-none rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-base text-white outline-none placeholder:text-zinc-500 focus:border-citron-400"
        />
        <button type="submit" disabled={pending || !input.trim()} className="btn-primary rounded-xl px-5 py-3 font-semibold disabled:cursor-not-allowed disabled:opacity-40">
          {t("Voye")}
        </button>
      </form>

      <p className="text-xs leading-relaxed text-zinc-500">
        {t("Repons yo soti nan yon asistan IA. Li ka fè erè, e li pa ka wè kont ou. Pa janm ekri modpas, PIN oswa kòd ou isit la. Pou yon pwoblèm sou kont ou oswa yon peman, ekri ekip la:")}{" "}
        <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-300">WhatsApp</a>
        {" · "}
        <a href={`mailto:${CONTACT_EMAIL}`} className="underline hover:text-zinc-300">{CONTACT_EMAIL}</a>
      </p>
    </div>
  );
}
