import { tk } from "@/lib/i18n/core";

// Fizo orè telefòn nan → zòn (pou estatistik Pro "Ayiti vs dyaspora"). Pa gen adrès, pa gen vil.
export const REGION_LABEL: Record<string, string> = {
  HT: tk("Ayiti"),
  US: tk("Etazini"),
  CA: tk("Kanada"),
  FR: tk("Frans"),
  ANTILLES: tk("Antiy fransè ak Giyàn"),
  DO: tk("Dominikani"),
  BR: tk("Brezil"),
  CL: tk("Chili"),
  MX: tk("Meksik"),
  CARIB: tk("Lòt peyi Karayib"),
  EU: tk("Lòt peyi Ewòp"),
  OTHER: tk("Lòt kote"),
  UNKNOWN: tk("Poko konnen"),
};

const CANADA = ["America/Toronto", "America/Montreal", "America/Vancouver", "America/Edmonton", "America/Winnipeg", "America/Halifax", "America/Regina", "America/St_Johns", "America/Moncton", "America/Whitehorse", "America/Iqaluit"];
const ANTILLES = ["America/Martinique", "America/Guadeloupe", "America/Cayenne", "America/St_Barthelemy", "America/Marigot"];
const CARIB = ["America/Nassau", "America/Grand_Turk", "America/Havana", "America/Jamaica", "America/Puerto_Rico", "America/Barbados", "America/Port_of_Spain", "America/Curacao", "America/Aruba", "America/Dominica", "America/St_Lucia", "America/Antigua", "America/Panama"];

export function regionOf(tz: string | null): string {
  if (!tz) return "UNKNOWN";
  if (tz === "America/Port-au-Prince") return "HT";
  if (CANADA.includes(tz)) return "CA";
  if (ANTILLES.includes(tz)) return "ANTILLES";
  if (tz === "America/Santo_Domingo") return "DO";
  if (tz === "America/Sao_Paulo" || tz === "America/Manaus" || tz === "America/Fortaleza" || tz === "America/Recife" || tz === "America/Bahia") return "BR";
  if (tz === "America/Santiago") return "CL";
  if (tz.startsWith("America/Mexico") || tz === "America/Cancun" || tz === "America/Monterrey" || tz === "America/Tijuana") return "MX";
  if (CARIB.includes(tz)) return "CARIB";
  if (tz === "Europe/Paris") return "FR";
  if (tz.startsWith("Europe/")) return "EU";
  if (tz.startsWith("America/") || tz.startsWith("US/") || tz === "Pacific/Honolulu") return "US";
  return "OTHER";
}
