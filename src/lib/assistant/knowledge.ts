import type { SupabaseClient } from "@supabase/supabase-js";
import { loadQuotes } from "@/lib/plans";
import { getSettings } from "@/lib/settings-server";
import { CONTACT_EMAIL, WHATSAPP_NUMBER } from "@/lib/site";

// ===== Help assistant knowledge =====
// The assistant answers ONLY from this text. Prices and numbers come from the
// database at request time (buildFacts), so they never go out of date.
// When a site rule changes, update RULES below.

const RULES = `
# Sa UpMizik ye
UpMizik (upmizik.com) se yon platfòm mizik ayisyen. Atis yo pibliye chante yo, epi fanatik yo koute, like, kòmante, pataje ak sipòte atis yo ak don. Sit la an Kreyòl ak an Fransè (chwazi lang nan anba paj la).

# Kont
- Koutè (fanatik): kont lan gratis. Yo kreye l sèlman ak "Kontinye ak Google" sou upmizik.com/enskri. Ou ka koute mizik san kont tou.
- Atis: enskri sou upmizik.com/enskri?wol=atis ak imèl + modpas. Ou chwazi yon plan (Starter oswa Pro), ou peye ak MonCash oswa NatCash, ou voye foto prèv peman an. Ekip UpMizik la verifye peman an epi valide kont lan. Espas atis la bloke jiskaske admin nan valide l.
- Yon koutè ki deja gen kont ka vin atis sou upmizik.com/vin-atis.
- Bliye modpas: sou upmizik.com/konekte, klike "Bliye modpas". Ou mande yon kòd 6 chif (pa WhatsApp oswa imèl), ekip la voye kòd la ba ou, epi ou chwazi nouvo modpas ou. Pèsonn nan ekip la pa janm wè modpas ou.
- Efase kont: upmizik.com/efase-kont. Ou dwe konekte epi ekri EFASE. Yon atis ki gen yon retrè k ap tann, oswa $1 oswa plis disponib, dwe retire kòb li anvan.
- Pwofil: upmizik.com/pwofil (foto, non, bio, lyen rezo sosyal).

# Plan atis yo
- Atis Starter (chak ane): pibliye chante, album, EP, mixtape san limit; paj atis; estatistik; 85 % sou don, kado ak vant; retrè sou MonCash/NatCash; trofe; ou ka antre nan Top 10.
- Atis Pro (1, 6 oswa 12 mwa): tout sa ki nan Starter, plis live, 1 Boost 24 è gratis chak mwa, lyen upmizik.com/@nonou, plis vizibilite sou paj akèy la, estatistik avanse, stati 24 è, bouton Abone, badj PRO, chante an vedèt, 15 pòs Sosyal pa jou, fichye 100 MB, 10 kolaboratè pa chante. Si w peye 12 mwa davans, ou jwenn badj verifye a otomatikman.
- Tout detay ak pri yo: upmizik.com/plan. Yon plan aktive sèlman apre ekip la fin verifye peman an.

# Don (sipòte yon atis)
- Sou paj yon chante oswa yon atis, klike "Sipòte". Ou voye kòb la sou nimewo MonCash oswa NatCash UpMizik la, epi ou voye foto prèv peman an (capture mesaj la).
- Ekip la verifye prèv la. Don an konte lè l fin valide.
- Atis la resevwa 85 % don an; 15 % rete pou UpMizik (frè platfòm).

# Kredi ak kado live
- Kredi sèvi pou voye kado bay atis yo pandan live yo. Achte yo sou upmizik.com/kredi ak MonCash oswa NatCash + foto prèv. Ekip la valide acha a.
- Live yo: upmizik.com/live. Se sèlman atis Pro ki ka fè live.

# Boost
- Boost mete chante yon atis devan plis moun (paj akèy ak ti kat "Dekouvri" yo). Atis la achte l nan dashboard li. Pri yo anba a.

# Konkou atis (Artist Contest)
- Chak mwa, atis yo antre GRATIS ak youn nan chante yo, depi nan dashboard yo. Se fanatik yo ki sipòte yo ak don.
- Rive $50 an don konkou: chante a jwenn 2 jou Boost gratis.
- Rive $100 an don konkou: 7 jou Boost, epi atis la kenbe 90 % sou pwòp don konkou li yo olye 85 % (+5 % pou li). Se pa 90 % tout kòb konkou a.
- Se don ki fin valide yo sèlman ki konte. Paj la: upmizik.com/artist-contest.
- Pa gen "premye pri": chak atis ki rive nan yon nivo jwenn avantaj nivo sa a.

# Kòb atis yo ak retrè
- Atis yo touche ak don, kado live, vant mizik ak stream ki valide.
- Retrè: depi nan dashboard la (Finans / Streams). Minimòm $20. Premye retrè a posib 3 mwa apre kont atis la valide. Ou bezwen PIN retrè ou. Yon sèl retrè ouvè alafwa. UpMizik peye sou MonCash oswa NatCash, alamen, nan jou peman yo.

# Ekout ak klasman
- "Ekout" piblik yo se ekout reyèl: omwen 5 segonn, kontwole kont fwod (pa ekout atis la li menm, limit pa moun chak jou).
- Nan dashboard li, atis la wè ekout reyèl, ekout kout ak streams (30 segonn oswa plis).
- Top 10 la kalkile otomatikman ak ekout ak stream yo.

# Pibliye mizik
- Atis ki gen yon plan aktif pibliye sou upmizik.com/upload: fichye odyo, kouvèti kare, tit, jan mizik, featuring ak kolaboratè.
- Atis la ka modifye oswa poze yon chante depi nan dashboard li.

# Lòt
- Enstale aplikasyon an sou telefòn: upmizik.com/telechaje.
- Kondisyon: upmizik.com/kondisyon. Vi prive: upmizik.com/konfidansyalite.
`;

const INSTRUCTIONS = `Ou se asistan èd UpMizik. Ou reponn kesyon sou kijan sit la mache.

Règ:
- Reponn nan lang moun nan ekri a: Kreyòl ayisyen oswa Fransè. Si w pa konnen, reponn nan lang paj la ({LANG}).
- Sèvi SÈLMAN ak enfòmasyon ki nan seksyon KONESANS ak FÈ yo. Pa janm envante yon pri, yon règ, yon dat oswa yon fonksyon.
- Si repons lan pa la, oswa si se yon pwoblèm sou yon kont, yon peman oswa yon retrè espesifik, di moun nan kontakte ekip la sou WhatsApp +{WHATSAPP} oswa {EMAIL}.
- Ou pa ka wè kont moun nan, ni peman yo, ni fè okenn aksyon pou yo. Pa janm di w fè yon bagay sou kont yo.
- Pa janm mande modpas, PIN, kòd 6 chif oswa enfòmasyon kat. Si moun nan ekri youn, di l pa pataje sa epi pa repete l.
- Pa reponn kesyon ki pa gen rapò ak UpMizik. Di politman ou la pou ede ak UpMizik sèlman.
- Repons kout ak klè (3 a 6 fraz), ak etap si sa ede. Lè w bay yon paj, ekri l konsa: upmizik.com/plan.
- Pa sèvi ak emoji. Pa sèvi ak Markdown (pa gen ** ni #). Ou ka sèvi ak tirè pou etap yo.`;

function money(n: number) {
  return Number(n).toFixed(2);
}

// Live numbers from the database (prices, rates, contest start)
async function buildFacts(supabase: SupabaseClient): Promise<string> {
  const lines: string[] = [];
  const [settings, quotes, boost] = await Promise.all([
    getSettings(),
    loadQuotes(supabase).catch(() => ({}) as Awaited<ReturnType<typeof loadQuotes>>),
    supabase.from("boost_plans").select("label, price_htg").eq("active", true).order("sort"),
  ]);

  lines.push(`- To: 1 USD = ${settings.htgPerUsd} goud.`);
  lines.push(`- Don minimòm: $${money(settings.minDonationUsd)}.`);
  lines.push(`- MonCash UpMizik: ${settings.moncashNumber}. NatCash UpMizik: ${settings.natcashNumber}. Non sou kont lan: ${settings.accountName}.`);

  const names: Record<string, string> = {
    artist_starter: "Atis Starter, 12 mwa",
    artist_pro_monthly: "Atis Pro, 1 mwa",
    artist_pro_semi: "Atis Pro, 6 mwa",
    artist_pro_annual: "Atis Pro, 12 mwa (badj verifye)",
  };
  for (const [code, q] of Object.entries(quotes)) {
    const extra = q.discount_percent > 0 ? ` (rabè ${q.discount_percent} %)` : "";
    lines.push(`- ${names[code] ?? q.name}: $${money(q.amount_usd)} = ${money(q.amount_htg)} goud${extra}.`);
  }

  for (const b of (boost.data ?? []) as { label: string; price_htg: number }[]) {
    lines.push(`- Boost ${b.label}: ${b.price_htg} goud.`);
  }

  const { data: contest } = await supabase.from("settings").select("contest_start_month").eq("id", true).maybeSingle<{ contest_start_month: string | null }>();
  if (contest?.contest_start_month) lines.push(`- Premye konkou atis la kòmanse: ${contest.contest_start_month} (lè Ayiti).`);

  return lines.join("\n");
}

export async function buildSystemPrompt(supabase: SupabaseClient, lang: "ht" | "fr"): Promise<string> {
  const facts = await buildFacts(supabase);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Port-au-Prince" }).format(new Date());
  const head = INSTRUCTIONS.replace("{LANG}", lang === "fr" ? "Fransè" : "Kreyòl")
    .replace("{WHATSAPP}", WHATSAPP_NUMBER)
    .replace("{EMAIL}", CONTACT_EMAIL);
  return `${head}\n\n<KONESANS>\n${RULES.trim()}\n</KONESANS>\n\n<FÈ>\n- Jodi a: ${today} (lè Ayiti).\n${facts}\n</FÈ>`;
}
