import { tk } from "@/lib/i18n/core";
// ===== Mesaj kat envitasyon footer a: yo chanje chak 2 èdtan (menm mesaj pou tout moun nan menm 2 è a) =====
// Pou ajoute oswa chanje yon mesaj: modifye lis yo anba a. "hl" = mo ki an jòn nan tit la.

export type FooterPromo = { badge: string; title: string; hl: string; after?: string; body: string; cta: string; href: string };

export const ARTIST_PROMOS: FooterPromo[] = [
  {
    badge: tk("Espas atis"),
    title: tk("Fanatik ou yo ap tann"),
    hl: tk("pwochen chante w"),
    after: tk("."),
    body: tk("Pibliye yon chante, fè yon live, oswa poste yon stati pou rete pre fanatik ou yo."),
    cta: tk("Pibliye yon chante"),
    href: "/upload",
  },
  {
    badge: tk("Live"),
    title: tk("Fè yon"),
    hl: tk("live jodi a"),
    after: tk(", resevwa kado."),
    body: tk("Fanatik ou yo ka voye kado an dirèk pandan live la. Chak kado vin lajan pou ou."),
    cta: tk("Kòmanse yon live"),
    href: "/live/nouvo",
  },
  {
    badge: tk("Stati 24 è"),
    title: tk("Montre yo sa w ap"),
    hl: tk("prepare nan estidyo a"),
    after: tk("."),
    body: tk("Yon ti videyo oswa yon foto an stati, epi abone ou yo resevwa yon notifikasyon touswit."),
    cta: tk("Poste yon stati"),
    href: "/dashboard",
  },
  {
    badge: tk("Boost"),
    title: tk("Mete chante w"),
    hl: tk("devan tout moun"),
    after: tk("."),
    body: tk("Ak yon Boost, chante w oswa pwofil ou parèt anlè paj akèy la epi nan pop-up vizitè yo."),
    cta: tk("Booste yon chante"),
    href: "/dashboard",
  },
  {
    badge: tk("Pwofil Pro"),
    title: tk("Vin atis"),
    hl: tk("Pro"),
    after: tk(", fè fanatik yo abone."),
    body: tk("Bouton « Abone », chante an vedèt sou paj ou, ak badj PRO a: abone ou yo pa rate anyen."),
    cta: tk("Wè avantaj Pro yo"),
    href: "/dashboard",
  },
  {
    badge: tk("Sosyal"),
    title: tk("Bay fanatik ou yo"),
    hl: tk("nouvèl ou"),
    after: tk("."),
    body: tk("Yon konsè, yon nouvo pwojè, yon mèsi: yon pòs nan Sosyal rive jwenn tout abone ou yo."),
    cta: tk("Ekri yon pòs"),
    href: "/dashboard",
  },
];

export const VISITOR_PROMOS: FooterPromo[] = [
  {
    badge: tk("Atis, sa a se pou ou"),
    title: tk("Yo renmen mizik ou. Kounye a yo ka"),
    hl: tk("sipòte w"),
    after: tk("."),
    body: tk("Kreye paj atis ou gratis. Resevwa sipò sou MonCash ak NatCash."),
    cta: tk("Enskri gratis"),
    href: "/enskri?wol=atis",
  },
  {
    badge: tk("Dekouvri"),
    title: tk("Gen"),
    hl: tk("nouvo talan"),
    after: tk(" k ap tann ou."),
    body: tk("Koute atis ayisyen yo, abone nan sa w renmen yo, epi pataje mizik yo ak zanmi w."),
    cta: tk("Wè atis yo"),
    href: "/atis",
  },
  {
    badge: tk("Kredi live"),
    title: tk("Voye yon"),
    hl: tk("kado an dirèk"),
    after: tk(" bay atis ou renmen."),
    body: tk("Achte kredi ak MonCash oswa NatCash, epi fè atis la wè ou pandan live li."),
    cta: tk("Achte kredi"),
    href: "/kredi",
  },
  {
    badge: tk("Manm afilye"),
    title: tk("Fè atis enskri,"),
    hl: tk("touche kòb"),
    after: tk("."),
    body: tk("Vin manm UpMizik: chak atis ki enskri ak pseudo ou rapòte w lajan chak mwa."),
    cta: tk("Vin manm"),
    href: "/manm",
  },
  {
    badge: tk("Sosyal"),
    title: tk("Swiv sa k ap pase nan"),
    hl: tk("mizik ayisyen"),
    after: tk("."),
    body: tk("Nouvèl, evènman ak nouvo pwojè atis yo, tout nan yon sèl kote."),
    cta: tk("Ale nan Sosyal"),
    href: "/sosyal",
  },
];

// Chak 2 è: yon lòt mesaj, nan yon lòd melanje (7 pa gen okenn divizè komen ak 5 ni 6, kidonk tout mesaj yo pase)
export function promoForNow(list: FooterPromo[], now = Date.now()) {
  const slot = Math.floor(now / (2 * 3600 * 1000));
  return list[(slot * 7 + 3) % list.length];
}
