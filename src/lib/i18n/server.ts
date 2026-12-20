// Kòd sèvè sèlman (li li cookies ak headers Next.js yo)
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, isLang, langFromAcceptLanguage, makeT, type Lang } from "./core";

// Lang moun nan (kòd sèvè): chwa li fè nan footer a, sinon lang navigatè li
export function getLang(): Lang {
  const saved = cookies().get(LANG_COOKIE)?.value;
  if (isLang(saved)) return saved;
  return langFromAcceptLanguage(headers().get("accept-language"));
}

// Fonksyon tradiksyon an pou paj ak konpozan sèvè yo: const t = getT()
export function getT() {
  return makeT(getLang());
}
