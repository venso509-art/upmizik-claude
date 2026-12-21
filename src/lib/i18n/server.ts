// Kòd sèvè sèlman (li li cookies ak headers Next.js yo)
import { cookies, headers } from "next/headers";
import { LANG_COOKIE, isLang, langFromAcceptLanguage, makeT, type Lang } from "./core";

// Lang moun nan (kòd sèvè): chwa li fè nan footer a, sinon lang navigatè li
export async function getLang(): Promise<Lang> {
  const saved = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(saved)) return saved;
  return langFromAcceptLanguage((await headers()).get("accept-language"));
}

// Fonksyon tradiksyon an pou paj ak konpozan sèvè yo: const t = getT()
export async function getT() {
  return makeT(await getLang());
}
