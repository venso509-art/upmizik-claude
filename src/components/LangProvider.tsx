"use client";

import { createContext, useContext, useMemo } from "react";
import { makeT, type Lang, type T } from "@/lib/i18n/core";

const LangContext = createContext<{ lang: Lang; t: T }>({ lang: "ht", t: makeT("ht") });

// Bay lang nan ak t() a tout konpozan kliyan yo (layout la mete l anlè tout sit la)
export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  const value = useMemo(() => ({ lang, t: makeT(lang) }), [lang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

// Nan yon konpozan "use client": const { t, lang } = useT();
export function useT() {
  return useContext(LangContext);
}
