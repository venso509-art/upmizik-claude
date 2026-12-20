// ===== Lang sit la: Kreyòl (ht) ak Fransè (fr) =====
// Tèks yo ekri an Kreyòl dirèkteman nan kòd la, nan t(…).
// Diksyonè fr.ts la bay vèsyon franse a. Si yon tèks poko tradui, li rete an Kreyòl (sit la pa kraze).
// PA JANM tradui sa moun yo antre (non chante, non atis, non album, bio, pòs, kòmantè).
import { FR } from "./fr";

export type Lang = "ht" | "fr";
export const LANGS: Lang[] = ["ht", "fr"];
export const LANG_COOKIE = "upmizik-lang";
export const LANG_LABEL: Record<Lang, string> = { ht: "Kreyòl", fr: "Français" };

export type Vars = Record<string, string | number>;
export type T = (text: string, vars?: Vars) => string;

// Ranplase {non} yo ak valè yo, egz: "{n} chante" + { n: 3 }
function fill(text: string, vars?: Vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function makeT(lang: Lang): T {
  if (lang === "ht") return fill;
  return (text, vars) => fill(FR[text] ?? text, vars);
}

export function isLang(v: unknown): v is Lang {
  return v === "ht" || v === "fr";
}

// Premye vizit (pa gen chwa anrejistre): lang telefòn/navigatè a. Fransè → fr, tout lòt → Kreyòl.
export function langFromAcceptLanguage(header: string | null | undefined): Lang {
  if (!header) return "ht";
  const first = header
    .split(",")
    .map((p) => p.trim().split(";")[0].toLowerCase())
    .find((code) => code.startsWith("ht") || code.startsWith("fr"));
  return first?.startsWith("fr") ? "fr" : "ht";
}

// Lokal pou dat ak chif yo
export function locale(lang: Lang) {
  return lang === "fr" ? "fr-FR" : "fr-HT";
}

// Makè pou tèks ki tradui pita (egz: mesaj yon server action ke navigatè a pase nan t()).
// Li pa chanje anyen; li jis pèmèt scripts/i18n-check.mjs jwenn tèks la.
export const tk = (text: string) => text;
