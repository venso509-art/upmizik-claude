import type { SupabaseClient } from "@supabase/supabase-js";
import { tk } from "@/lib/i18n/core";

// ===== Plan abònman yo (migration 20270101000020_subscription_plans.sql) =====
// Pri yo soti nan fonksyon SQL plan_quote: navigatè a montre yo sèlman, li pa janm voye yo.

export type PlanCode = "free_listener" | "artist_starter" | "artist_pro_monthly" | "artist_pro_semi" | "artist_pro_annual";
export type ProOption = "artist_pro_monthly" | "artist_pro_semi" | "artist_pro_annual";

export type PlanQuote = {
  code: PlanCode;
  family: "listener" | "artist_starter" | "artist_pro";
  name: string;
  billing_cycle: string;
  months: number;
  list_price_usd: number;
  discount_percent: number;
  amount_usd: number;
  amount_htg: number;
  savings_usd: number;
  grants_verified_badge: boolean;
};

export const PAID_CODES: PlanCode[] = ["artist_starter", "artist_pro_monthly", "artist_pro_semi", "artist_pro_annual"];
export const PRO_OPTIONS: ProOption[] = ["artist_pro_monthly", "artist_pro_semi", "artist_pro_annual"];

// Plan yon atis ka chwazi lè l ap enskri (Starter oswa Pro)
export type ArtistPlanCode = "artist_starter" | ProOption;
export const ARTIST_PLAN_CODES: ArtistPlanCode[] = ["artist_starter", ...PRO_OPTIONS];
export const isArtistPlan = (v: unknown): v is ArtistPlanCode => ARTIST_PLAN_CODES.includes(v as ArtistPlanCode);
// Valè ki soti nan yon fòm: yon plan atis valid, sinon Starter
export const artistPlanFrom = (v: unknown): ArtistPlanCode => (isArtistPlan(v) ? v : "artist_starter");

// Avantaj chak plan (tradui ak t() sou paj la)
export const PLAN_FEATURES: Record<"listener" | "artist_starter" | "artist_pro", string[]> = {
  listener: [
    tk("Koute tout mizik yo gratis"),
    tk("Sove mizik pou koute san entènèt"),
    tk("Dekouvri atis ayisyen"),
    tk("Abone nan atis ou renmen"),
    tk("Sipòte atis yo ak MonCash ak NatCash"),
    tk("Voye kado pandan live yo"),
    tk("Achte mizik pou kenbe l"),
  ],
  artist_starter: [
    tk("Pibliye chante, album, EP ak mixtape san limit"),
    tk("Paj atis pa w: bio, rezo sosyal, diskografi"),
    tk("Estatistik ekout, stream ak don"),
    tk("85% pou ou sou chak don, kado ak vant"),
    tk("Vann mizik ou ak kredi"),
    tk("Retire lajan ou sou MonCash ak NatCash"),
    tk("Trofe ak disk sètifikasyon (Ajan, Lò, Platin)"),
    tk("Ou ka antre nan Top 10 la"),
  ],
  artist_pro: [
    tk("Badj verifye otomatik si w peye 12 mwa davans"),
    tk("Tout sa ki nan Starter"),
    tk("Fè live an dirèk epi resevwa kado"),
    tk("1 Boost 24 è gratis chak mwa"),
    tk("Lyen pwofil pa w: upmizik.com/@nonou"),
    tk("Plis vizibilite sou paj akèy la"),
    tk("Estatistik avanse (lè, peyi, pi gwo fanatik)"),
    tk("Stati 24 è, epi wè kiyès ki gade yo"),
    tk("Bouton Abone: fanatik ou yo jwenn notifikasyon pou chak nouvo chante"),
    tk("Badj PRO, epi ou parèt an premye nan lis atis yo"),
    tk("Chante an vedèt anlè paj ou"),
    tk("15 pòs Sosyal pa jou, ki rete 60 jou"),
    tk("Fichye 100 MB ak 10 kolaboratè pa chante"),
  ],
};

export async function loadQuotes(supabase: SupabaseClient): Promise<Record<string, PlanQuote>> {
  const rows = await Promise.all(PAID_CODES.map((code) => supabase.rpc("plan_quote", { p_code: code })));
  const out: Record<string, PlanQuote> = {};
  for (const r of rows) {
    const q = (r.data as PlanQuote[] | null)?.[0];
    if (q) {
      out[q.code] = {
        ...q,
        list_price_usd: Number(q.list_price_usd),
        discount_percent: Number(q.discount_percent),
        amount_usd: Number(q.amount_usd),
        amount_htg: Number(q.amount_htg),
        savings_usd: Number(q.savings_usd),
      };
    }
  }
  return out;
}

export const usd = (n: number) => `$${n.toFixed(2)}`;
export const isActiveUntil = (iso: string | null | undefined) => !!iso && new Date(iso).getTime() > Date.now();

// Mesaj erè ki soti nan baz done a (request_subscription): FormMessage tradui yo
export const PLAN_DB_MESSAGES = [
  tk("Ou dwe konekte"),
  tk("Plan sa a pa egziste"),
  tk("Se atis ki apwouve yo sèlman ki ka chwazi plan sa a"),
  tk("Foto prèv la pa valid"),
  tk("Ou gen yon peman k ap tann deja. Ekip la ap verifye l byento."),
];
