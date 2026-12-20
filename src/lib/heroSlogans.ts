import { tk } from "@/lib/i18n/core";
// ===== Gwo fraz anlè paj akèy la: li chanje chak 6 èdtan (menm fraz pou tout moun nan menm 6 è a) =====
// Pou ajoute oswa chanje yon fraz: modifye lis la. "hl" = mo ki an jòn (degrade) nan fen fraz la.

export type HeroSlogan = { text: string; hl: string };

export const HERO_SLOGANS: HeroSlogan[] = [
  { text: tk("Chak Ekout Pouse Yon"), hl: tk("Atis Ayisyen") },
  { text: tk("Mizik Ou Renmen An Merite"), hl: tk("Sipò Ou") },
  { text: tk("Yon Klik Pou Ou, Yon Pa Pou"), hl: tk("Kilti Nou") },
  { text: tk("Koute Lokal, Fè"), hl: tk("Talan Nou Monte") },
  { text: tk("Pwochen Gwo Zetwal La Ap Tann"), hl: tk("Zòrèy Ou") },
  { text: tk("Konpa, Rap, Rasin: Tout Son"), hl: tk("Peyi A La") },
  { text: tk("Fè Atis Ou Renmen An"), hl: tk("Tande Vwa Ou") },
  { text: tk("Mizik Ayisyen An Gen Kay Li:"), hl: tk("UpMizik") },
  { text: tk("Pa Sèlman Koute, Ede Yo"), hl: tk("Grandi") },
  { text: tk("Chak Pataj Mete Yon Atis"), hl: tk("Sou Wout Siksè") },
  { text: tk("Lakay Nou, Son Nou,"), hl: tk("Fyète Nou") },
  { text: tk("Dekouvri Talan Ki Poko"), hl: tk("Sou Radyo") },
];

// Chak 6 è: yon lòt fraz, nan yon lòd melanje (5 pa gen okenn divizè komen ak 12, kidonk tout fraz yo pase)
export function sloganForNow(now = Date.now()) {
  const slot = Math.floor(now / (6 * 3600 * 1000));
  return HERO_SLOGANS[(slot * 5) % HERO_SLOGANS.length];
}
