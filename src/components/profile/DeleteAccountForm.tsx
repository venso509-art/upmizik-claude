"use client";

import { useActionState, useState } from "react";
import { deleteAccount, type DeleteState } from "@/app/efase-kont/actions";
import { useT } from "@/components/LangProvider";

export function DeleteAccountForm() {
  const { t } = useT();
  const [state, action, pending] = useActionState<DeleteState, FormData>(deleteAccount, undefined);
  const [typed, setTyped] = useState("");
  const ready = typed.trim().toUpperCase() === "EFASE";

  return (
    <form action={action} className="space-y-3">
      <label htmlFor="confirm" className="block text-sm text-zinc-300">
        {t("Pou konfime, ekri EFASE anba a:")}
      </label>
      <input
        id="confirm"
        name="confirm"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-white outline-none focus:border-red-400"
      />
      {state?.error && (
        <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
          {t(state.error)}
        </p>
      )}
      <button
        type="submit"
        disabled={!ready || pending}
        className="w-full rounded-xl bg-red-600 px-4 py-3 font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
      >
        {pending ? t("N ap efase kont lan…") : t("Efase kont mwen nèt")}
      </button>
    </form>
  );
}
