// Translates notification texts written by the database (always in Kreyòl) at display time.
// The DB keeps one language; each phrase pattern below maps to French. Parts that are not
// recognised (names, song titles, messages typed by people, admin messages) stay as they are.
import type { Lang } from "./core";

type Rule = [RegExp, string | ((...m: string[]) => string)];

const LEVELS: Record<string, string> = {
  "Zetwal k ap monte": "Étoile montante",
  Zetwal: "Étoile",
  Diaman: "Diamant",
  Lejand: "Légende",
  "Kalifye pou ✓": "Éligible au ✓",
  Bwonz: "Bronze",
  Ajan: "Argent",
  "Lò": "Or",
  Platin: "Platine",
};
const GIFTS: Record<string, string> = {
  Woz: "Rose",
  Kafe: "Café",
  Tanbou: "Tambour",
  Lyon: "Lion",
  "Kouwòn": "Couronne",
  Avyon: "Avion",
  Fize: "Fusée",
  Chato: "Château",
  Diaman: "Diamant",
};
// "🔥 Zetwal k ap monte" -> "🔥 Étoile montante" (built with new RegExp: the TS target refuses the u flag in a literal)
const LEVEL_RE = new RegExp("^(\\P{L}*)(.*)$", "u");
function level(name: string) {
  const m = name.match(LEVEL_RE);
  const [prefix, rest] = m ? [m[1], m[2]] : ["", name];
  return prefix + (LEVELS[rest] ?? rest);
}
// default names the DB uses when a person has no display name
const NAMES: Record<string, string> = { "Yon fanatik": "Un fan", "Yon atis": "Un artiste", "Atis la": "L'artiste", "Yon moun": "Quelqu'un" };
function who(name: string) {
  const m = name.match(/^(.*?)(Yon fanatik|Yon atis|Atis la|Yon moun)$/);
  return m ? m[1] + NAMES[m[2]] : name;
}
function gift(name: string) {
  return GIFTS[name] ?? name;
}

// Order matters: longer / more specific phrases first.
const RULES: Rule[] = [
  // ---- account ----
  [/Kont atis ou apwouve!/g, "Votre compte artiste est approuvé !"],
  [/Byenvini sou UpMizik! Kont ou aktif kounye a: ou ka kòmanse pibliye mizik ou\./g,
    "Bienvenue sur UpMizik ! Votre compte est actif : vous pouvez commencer à publier votre musique."],
  [/Kont ou debloke/g, "Votre compte est débloqué"],
  [/Ou ka pibliye mizik ankò sou UpMizik\./g, "Vous pouvez de nouveau publier de la musique sur UpMizik."],
  [/Kont manm ou bloke/g, "Votre compte membre est bloqué"],
  [/Kont ou bloke/g, "Votre compte est bloqué"],
  [/Ou pa ka pibliye mizik pou kounye a\. Si w panse se yon erè, kontakte ekip UpMizik la\./g,
    "Vous ne pouvez pas publier de musique pour le moment. Si vous pensez que c'est une erreur, contactez l'équipe UpMizik."],
  [/Prèv enskripsyon ou rejte/g, "Votre preuve d'inscription a été refusée"],
  [/Ou ka voye yon nouvo prèv sou paj « Vin atis » la\./g, "Vous pouvez envoyer une nouvelle preuve sur la page « Devenir artiste »."],
  [/Ou ka voye yon nouvo prèv sou dashboard ou\./g, "Vous pouvez envoyer une nouvelle preuve sur votre tableau de bord."],
  [/Kont ou verifye!/g, "Votre compte est vérifié !"],
  [/Ekip UpMizik la verifye kont ou\. Yon ti ✓ ap parèt bò kote non ou sou tout sit la\./g,
    "L'équipe UpMizik a vérifié votre compte. Un petit ✓ apparaîtra à côté de votre nom sur tout le site."],
  [/Ou se atis UpMizik kounye a!/g, "Vous êtes maintenant artiste sur UpMizik !"],
  [/Ekip la valide demann ou\. Ou ka pibliye premye chante w depi kounye a nan espas atis ou\./g,
    "L'équipe a validé votre demande. Vous pouvez publier votre première chanson dès maintenant dans votre espace artiste."],

  // ---- levels ----
  [/Nouvo nivo: (.+)/g, (_, n) => `Nouveau niveau : ${level(n)}`],
  [/Fanatik ou yo voye plis pase \$(\d+) don ba ou sou UpMizik\. Bravo!/g, (_, n) => `Vos fans vous ont envoyé plus de $${n} de dons sur UpMizik. Bravo !`],
  [/Mizik ou depase ([\d\s.,]+) ekout \+ stream sou UpMizik\./g, (_, n) => `Votre musique a dépassé ${n.trim()} écoutes + streams sur UpMizik.`],
  [/Mizik ou depase ([\d\s.,]+) ekout sou UpMizik!/g, (_, n) => `Votre musique a dépassé ${n.trim()} écoutes sur UpMizik !`],
  [/Nivo sa a gen yon plak fizik \(si w gen omwen \$100 don\)\./g, "Ce niveau donne droit à une plaque physique (si vous avez au moins $100 de dons)."],
  [/Plak ou an sou wout!/g, "Votre plaque est en route !"],
  [/Ekip UpMizik la voye plak (.+?) ou a\./g, (_, n) => `L'équipe UpMizik a envoyé votre plaque ${level(n)}.`],

  // ---- donations, gifts, sales ----
  [/Ou resevwa yon don!/g, "Vous avez reçu un don !"],
  [/(.+?) voye \$([\d\s.,]+) \(([\d\s.,]+) goud\)/g, (_, w, usd, htg) => `${who(w)} a envoyé $${usd} (${htg} gourdes)`],
  [/ pou chante « /g, " pour la chanson « "],
  [/Pa w: ([\d\s.,]+) goud\. L ap disponib pou retrè depi mwa sa a fini\./g, (_, n) => `Votre part : ${n} gourdes. Disponible au retrait dès la fin de ce mois.`],
  [/([\d\s.,]+) goud ajoute sou balans ou\./g, (_, n) => `${n.trim()} gourdes ajoutées à votre solde.`],
  [/Mesaj: « /g, "Message : « "],
  [/Ou touche sou yon featuring!/g, "Vous gagnez sur un featuring !"],
  [/Yon don \$([\d\s.,]+) valide sou chante « /g, (_, n) => `Un don de $${n} validé sur la chanson « `],
  [/Pa w \(([\d\s.,]+)%\): ([\d\s.,]+) goud\./g, (_, p, n) => `Votre part (${p} %) : ${n} gourdes.`],
  [/Kado sou yon chante ou nan featuring/g, "Cadeau sur une chanson où vous êtes en featuring"],
  [/Ou resevwa yon kado!/g, "Vous avez reçu un cadeau !"],
  [/(.+?) voye (\S+) (\S+) x(\d+) sou /g, (_, w, emoji, name, qty) => `${who(w)} a envoyé ${emoji} ${gift(name)} x${qty} sur `],
  [/sur pwofil ou/g, "sur votre profil"],
  [/Ou vann yon chante!/g, "Vous avez vendu une chanson !"],
  [/Ou vann yon pwojè!/g, "Vous avez vendu un projet !"],
  [/(.+?) achte « /g, (_, w) => `${who(w)} a acheté « `],

  // ---- withdrawals, streams ----
  [/Retrè ou a peye/g, "Votre retrait a été payé"],
  [/Retrè ou a rejte/g, "Votre retrait a été refusé"],
  [/Retrè ou a pa pase/g, "Votre retrait n'est pas passé"],
  [/([\d\s.,]+) goud voye sou (MonCash|NatCash) /g, (_, n, m) => `${n.trim()} gourdes envoyées sur ${m} `],
  [/Demann retrè ([\d\s.,]+) goud la rejte\. Lajan an tounen sou balans ou\./g, (_, n) => `La demande de retrait de ${n} gourdes a été refusée. L'argent est revenu sur votre solde.`],
  [/Retrè (\$[\d\s.,]+) la: /g, (_, n) => `Retrait de ${n} : `],
  [/Lajan an retounen sou balans ou\./g, "L'argent est revenu sur votre solde."],
  [/Nou voye ([\d\s.,]+) HTG \((\$[\d\s.,]+) a ([\d.,]+) HTG pou 1 USD\) sou (MonCash|NatCash)\./g,
    (_, htg, usd, rate, m) => `Nous avons envoyé ${htg} HTG (${usd} à ${rate} HTG pour 1 USD) sur ${m}.`],
  [/Lajan streams disponib/g, "Argent des streams disponible"],
  [/Lajan streams ou pou (\d{2}\/\d{4}) disponib kounye a: /g, (_, m) => `L'argent de vos streams pour ${m} est disponible : `],
  [/Kolaboratè ou a resevwa pa l/g, "Votre collaborateur a reçu sa part"],
  [/UpMizik voye ([\d\s.,]+) HTG bay (.+?) pou pa l nan streams chante ou yo\./g,
    (_, n, c) => `UpMizik a envoyé ${n} HTG à ${c} pour sa part des streams de vos chansons.`],

  // ---- songs, posts, comments, likes, follows ----
  [/Nouvo chante: « /g, "Nouvelle chanson : « "],
  [/(.+?) fenk pibliye « (.+?) »\. Klike pou w se youn nan premye moun ki tande l!/g,
    (_, w, title) => `${who(w)} vient de publier « ${title} ». Cliquez pour être parmi les premiers à l'écouter !`],
  [/(.+?) gen yon nouvèl pou ou/g, (_, w) => `${who(w)} a une nouvelle pour vous`],
  [/(.+?) reponn kòmantè w/g, (_, w) => `${who(w)} a répondu à votre commentaire`],
  [/(.+?) kòmante pòs ou/g, (_, w) => `${who(w)} a commenté votre publication`],
  [/(.+?) kòmante « chante w »/g, (_, w) => `${who(w)} a commenté votre chanson`],
  [/(.+?) kòmante « /g, (_, w) => `${who(w)} a commenté « `],
  [/(.+?) reponn stati ou/g, (_, w) => `${who(w)} a répondu à votre statut`],
  [/(.+?) renmen stati ou!/g, (_, w) => `${who(w)} aime votre statut !`],
  [/(.+?) renmen pòs ou!/g, (_, w) => `${who(w)} aime votre publication !`],
  [/(.+?) renmen « chante w »!/g, (_, w) => `${who(w)} aime votre chanson !`],
  [/(.+?) renmen « (.+) »!/g, (_, w, what) => `${who(w)} aime « ${what} » !`],
  [/Yon nouvo ❤️/g, "Un nouveau ❤️"],
  [/(.+?) abone nan ou!/g, (_, w) => `${who(w)} s'est abonné à vous !`],
  [/Yon nouvo abone/g, "Un nouvel abonné"],
  [/(.+?) poste yon nouvo stati/g, (_, w) => `${who(w)} a publié un nouveau statut`],
  [/Gade l anvan li disparèt nan 24 è/g, "Regardez-le avant qu'il disparaisse dans 24 h"],

  // ---- Pro, plans, boosts ----
  [/Ou se atis Pro kounye a!/g, "Vous êtes maintenant artiste Pro !"],
  [/Mèsi! Pwofil Pro ou aktive jiska ([\d/]+)\. Ekip la ap tcheke prèv peman an\./g,
    (_, d) => `Merci ! Votre profil Pro est actif jusqu'au ${d}. L'équipe vérifie la preuve de paiement.`],
  [/Pwofil Pro ou retire/g, "Votre profil Pro a été retiré"],
  [/Pwofil Pro ou aktive ankò/g, "Votre profil Pro est de nouveau actif"],
  [/Ekip UpMizik la konfime peman Pro ou a\./g, "L'équipe UpMizik a confirmé votre paiement Pro."],
  [/Demann Pro ou an resevwa/g, "Votre demande Pro a été reçue"],
  [/Mèsi! Ekip UpMizik la ap verifye peman an\. Badj PRO a ap parèt sou pwofil ou depi yo valide l\./g,
    "Merci ! L'équipe UpMizik vérifie le paiement. Le badge PRO apparaîtra sur votre profil dès sa validation."],
  [/Demann Pro ou pa aksepte/g, "Votre demande Pro n'a pas été acceptée"],
  [/Nou pa jwenn peman Pro ou a\. Verifye l epi voye yon nouvo demann, oswa kontakte ekip UpMizik la\./g,
    "Nous n'avons pas trouvé votre paiement Pro. Vérifiez-le et envoyez une nouvelle demande, ou contactez l'équipe UpMizik."],
  [/Nou pa jwenn peman Pro ou a\. Kontakte ekip UpMizik la si se yon erè\./g,
    "Nous n'avons pas trouvé votre paiement Pro. Contactez l'équipe UpMizik si c'est une erreur."],
  [/Ekip UpMizik la valide peman ou\. Pwofil Pro ou aktif jiska ([\d/]+)\./g,
    (_, d) => `L'équipe UpMizik a validé votre paiement. Votre profil Pro est actif jusqu'au ${d}.`],
  [/Ekip UpMizik la valide peman ou\. Plan ou aktif jiska ([\d/]+)\./g,
    (_, d) => `L'équipe UpMizik a validé votre paiement. Votre plan est actif jusqu'au ${d}.`],
  [/ Badj verifye a parèt sou pwofil ou\./g, " Le badge vérifié apparaît sur votre profil."],
  [/Peman plan ou an resevwa/g, "Le paiement de votre plan a été reçu"],
  [/Mèsi! Ekip UpMizik la ap verifye peman an\. Plan ou ap aktive depi yo valide l\./g,
    "Merci ! L'équipe UpMizik vérifie le paiement. Votre plan sera activé dès sa validation."],
  [/Peman plan ou pa aksepte/g, "Le paiement de votre plan n'a pas été accepté"],
  [/^Plan (.+) ou aktif$/g, (_, p) => `Votre plan ${p} est actif`],
  [/Demann boost ou an rive!/g, "Votre demande de boost est arrivée !"],
  [/Ekip la ap verifye peman an epi aktive l byento\./g, "L'équipe vérifie le paiement et l'activera bientôt."],
  [/Boost la pa aktive/g, "Le boost n'est pas activé"],
  [/Nou pa jwenn peman boost (.*?) la\. Kontakte ekip UpMizik la si se yon erè\./g,
    (_, l) => `Nous n'avons pas trouvé le paiement du boost ${l === "pwofil ou" ? "de votre profil" : l}. Contactez l'équipe UpMizik si c'est une erreur.`],
  [/Boost gratis ou an aktif/g, "Votre boost gratuit est actif"],
  [/Boost ou an aktive!/g, "Votre boost est activé !"],
  [/Boost pwofil ou/g, "Boost de votre profil"],
  [/ aktif jiska ([\d/]+(?: \d{2}:\d{2})?)\./g, (_, d) => ` actif jusqu'au ${d}.`],
  [/Fanatik yo ap wè l an premye!/g, "Les fans le verront en premier !"],

  // ---- credits and lives ----
  [/(\d+) kredi ajoute!/g, (_, n) => `${n} crédits ajoutés !`],
  [/Ekip UpMizik la valide acha ou\. Ou ka voye kado nan live yo kounye a\./g,
    "L'équipe UpMizik a validé votre achat. Vous pouvez envoyer des cadeaux pendant les lives."],
  [/Acha kredi ou pa valide/g, "Votre achat de crédits n'est pas validé"],
  [/(.+?) ap fè live kounye a!/g, (_, w) => `${who(w)} est en live maintenant !`],
  [/Vin gade l epi voye yon kado!/g, "Venez regarder et envoyez un cadeau !"],
  [/Ou bloke pou live yo/g, "Vous êtes bloqué pour les lives"],
  [/Ou pa ka fè live jiska ([\d/]+)\. /g, (_, d) => `Vous ne pouvez pas faire de live jusqu'au ${d}. `],
  [/(.+?) envite w monte nan live li!/g, (_, w) => `${who(w)} vous invite à monter dans son live !`],
  [/Antre nan live la pou w aksepte envitasyon an\./g, "Entrez dans le live pour accepter l'invitation."],
  [/(.+?) di w mèsi!/g, (_, w) => `${who(w)} vous dit merci !`],

  // ---- affiliate members ----
  [/Yon nouvo atis konte pou ou!/g, "Un nouvel artiste compte pour vous !"],
  [/(.+?) fèk apwouve sou UpMizik\. \+1 nan objektif ou!/g, (_, w) => `${who(w)} vient d'être approuvé sur UpMizik. +1 pour votre objectif !`],
  [/Ou gen 2 jou promo!/g, "Vous avez 2 jours de promo !"],
  [/Paske ou enskri ak pseudo (.+?), pwofil ou parèt an premye sou UpMizik pandan 2 jou\./g,
    (_, p) => `Comme vous vous êtes inscrit avec le pseudo ${p}, votre profil apparaît en premier sur UpMizik pendant 2 jours.`],
  [/Ou se manm afilye UpMizik kounye a!/g, "Vous êtes maintenant membre affilié UpMizik !"],
  [/Pseudo ou: (.+?)\. Pataje l ak atis yo pou yo enskri\./g, (_, p) => `Votre pseudo : ${p}. Partagez-le avec les artistes pour qu'ils s'inscrivent.`],
  [/Demann manm ou pa aksepte/g, "Votre demande de membre n'a pas été acceptée"],
  [/ Ou ka korije l epi voye l ankò\./g, " Vous pouvez la corriger et l'envoyer à nouveau."],
  [/Kontakte ekip UpMizik la pou plis enfòmasyon\./g, "Contactez l'équipe UpMizik pour plus d'informations."],
  [/Peman manm ou voye!/g, "Votre paiement de membre a été envoyé !"],
  [/([\d\s.,]+) \$ pou (\d+) atis \((\d{2}\/\d{4})\)\./g, (_, n, k, m) => `${n.trim()} $ pour ${k} artiste(s) (${m}).`],
  [/(.+?) \(manm ekip UpMizik\) voye w tuto sa a pou ede w byen sèvi ak sit la\. Peze « Wè detay » pou w swiv etap yo youn pa youn\./g,
    (_, w) => `${who(w)} (membre de l'équipe UpMizik) vous envoie ce tutoriel pour bien utiliser le site. Appuyez sur « Voir le détail » pour suivre les étapes une à une.`],

  // ---- contest reservations (migration 051) ----
  [/Artist Contest la kòmanse demen/g, "L'Artist Contest commence demain"],
  [/Artist Contest la lanse!/g, "L'Artist Contest est lancé !"],
  [/Plas ou rezève ak « (.+?) »\. N ap antre l pou ou otomatikman a minwi \(lè Ayiti\)\./g,
    (_, x) => `Votre place est réservée avec « ${x} ». Nous l'inscrirons automatiquement à minuit (heure d'Haïti).`],
  [/Konkou a lanse a minwi \(lè Ayiti\)\. /g, "Le concours est lancé à minuit (heure d'Haïti). "],
  [/Chwazi chante w pou w pare\./g, "Choisissez votre chanson pour être prêt."],
  [/Kont atis ou poko valide: lè ekip la valide l, w ap ka antre\./g, "Votre compte artiste n'est pas encore validé : vous pourrez participer dès que l'équipe l'aura validé."],
  [/Kont atis ou poko valide\. Lè ekip la valide l, w ap ka antre depi nan dashboard ou\./g,
    "Votre compte artiste n'est pas encore validé. Dès que l'équipe l'aura validé, vous pourrez participer depuis votre tableau de bord."],
  [/« (.+?) » antre nan konkou a\. Pataje lyen ou pou fanatik ou yo ka sipòte w\./g,
    (_, x) => `« ${x} » participe au concours. Partagez votre lien pour que vos fans vous soutiennent.`],
  [/Nou pa t ka antre chante ou te rezève a: (.+?)\. Chwazi yon chante nan dashboard ou\./g,
    (_, r) => `Nous n'avons pas pu inscrire la chanson réservée : ${r}. Choisissez une chanson dans votre tableau de bord.`],
  [/Antre ak yon chante depi nan dashboard ou\./g, "Participez avec une chanson depuis votre tableau de bord."],
  [/Vin sipòte atis ou renmen yo\./g, "Venez soutenir vos artistes préférés."],
  [/Ou se atis\? Vin atis sou UpMizik pou w antre nan pwochen konkou a\./g,
    "Vous êtes artiste ? Devenez artiste sur UpMizik pour participer au prochain concours."],

  // ---- shared bits (last) ----
  [/^Rezon: /g, "Raison : "],
  [/\. Rezon: /g, ". Raison : "],
  [/^Referans: /g, "Référence : "],
  [/\. Referans: /g, ". Référence : "],
];

export function translateNotification(text: string, lang: Lang): string {
  if (lang === "ht" || !text) return text;
  // line by line so a pattern never spans two lines
  return text
    .split("\n")
    .map((line) => RULES.reduce((s, [re, to]) => s.replace(re, to as never), line))
    .join("\n");
}
