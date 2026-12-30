import { tk } from "@/lib/i18n/core";
// ===== Fòs modpas (enskripsyon): menm règ nan navigatè a AK sou sèvè a =====
export const PASSWORD_MIN = 8;

// Modpas moun itilize twòp: yo fasil pou devine menm si yo gen lèt ak chif
const COMMON = ["password", "motdepasse", "azerty", "qwerty", "123456", "12345678", "iloveyou", "upmizik", "ayiti", "haiti", "abc123", "admin"];

// Senbòl Supabase aksepte yo
const SYMBOL_RE = /[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/;

export type PasswordCheck = { ok: boolean; label: string };

export function passwordChecks(pw: string): PasswordCheck[] {
  return [
    { ok: pw.length >= PASSWORD_MIN, label: tk("Omwen 8 karaktè") },
    { ok: /[a-z]/.test(pw), label: tk("Yon lèt miniskil (a-z)") },
    { ok: /[A-Z]/.test(pw), label: tk("Yon lèt majiskil (A-Z)") },
    { ok: /\d/.test(pw), label: tk("Omwen yon chif") },
    { ok: SYMBOL_RE.test(pw), label: tk("Yon senbòl (egz: ! @ # . -)") },
  ];
}

// Retounen yon mesaj si modpas la twò fèb pou yo aksepte l, oswa null si li bon
export function passwordProblem(pw: string): string | null {
  if (pw.length < PASSWORD_MIN) return tk("Modpas la twò kout: li dwe gen omwen 8 karaktè."); // 8 = PASSWORD_MIN
  // Menm règ ak Supabase (Auth → Password requirements): miniskil, majiskil, chif AK senbòl
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw) || !SYMBOL_RE.test(pw))
    return tk("Modpas la dwe gen yon lèt miniskil, yon lèt majiskil, yon chif AK yon senbòl (egz: Konpa2026!).");
  const lower = pw.toLowerCase();
  if (COMMON.some((c) => lower.includes(c)) && pw.length < 12) return tk("Modpas sa a twò fasil pou devine. Chwazi yon lòt.");
  if (/^(.)\1+$/.test(pw)) return tk("Modpas la pa ka se menm karaktè a repete.");
  return null;
}

// 0 = fèb, 1 = mwayen, 2 = bon, 3 = fò
export function passwordScore(pw: string): 0 | 1 | 2 | 3 {
  if (!pw || passwordProblem(pw)) return 0;
  let s = 1;
  if (pw.length >= 10) s++;
  if (/[A-ZÀ-Ý]/.test(pw) && /[^A-Za-zÀ-ÿ0-9]/.test(pw)) s++;
  else if (/[A-ZÀ-Ý]/.test(pw) || /[^A-Za-zÀ-ÿ0-9]/.test(pw)) s = Math.max(s, 2);
  return Math.min(3, s) as 1 | 2 | 3;
}
