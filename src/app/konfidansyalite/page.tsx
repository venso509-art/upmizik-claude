import type { Metadata } from "next";
import { LegalPage, type LegalDoc } from "@/components/legal/LegalPage";
import { getLang } from "@/lib/i18n/server";
import { CONTACT_EMAIL } from "@/lib/site";

const HT: LegalDoc = {
  title: "Règ konfidansyalite",
  updated: "Dènye mizajou: 20 desanm 2026",
  intro:
    "UpMizik (upmizik.com) se yon platfòm pou koute ak sipòte mizik ayisyen. Paj sa a esplike ki enfòmasyon nou kolekte sou ou, poukisa, ak kiyès nou pataje yo. Lè w itilize UpMizik, ou dakò ak règ sa yo.",
  other: { href: "/kondisyon", label: "Kondisyon itilizasyon" },
  sections: [
    {
      title: "Enfòmasyon nou kolekte",
      body: [
        [
          "Kont ou: non, imèl ak modpas ou. Modpas la chifre: pèsonn pa ka li l, menm ekip UpMizik la.",
          "Si w konekte ak Google: Google ba nou non w ak imèl ou sèlman.",
          "Atis yo: nimewo telefòn/WhatsApp, zòn, PIN retrè (chifre), nimewo MonCash/NatCash pou retrè, foto prèv peman ak referans tranzaksyon.",
          "Manm afilye yo: non konplè ak foto pyès idantite pou verifye demann nan.",
          "Aktivite w sou sit la: chante ou koute, like, kòmantè, abònman, kado, kredi ak don.",
          "Enfòmasyon teknik: adrès IP ak kalite navigatè lè w konekte (pou sekirite kont ou), ak abònman notifikasyon push si w aktive yo.",
          "Ti fichye nan navigatè w (cookies ak stockage local): pou kenbe w konekte, sonje lang ou, tèm ou ak preferans lektè mizik la.",
        ],
      ],
    },
    {
      title: "Poukisa nou itilize yo",
      body: [
        [
          "Kreye ak jere kont ou, epi kenbe l an sekirite.",
          "Konte ekout ak streams yo, epi peye atis yo ak kolaboratè yo pa yo.",
          "Verifye peman MonCash/NatCash yo (plan, kredi, don) ak demann retrè yo.",
          "Voye notifikasyon ou mande (nouvo chante, mesaj, kado).",
          "Montre atis yo estatistik sou mizik yo. Estatistik sa yo pa montre enfòmasyon prive koutè yo.",
          "Anpeche fwod ak abi.",
        ],
        "Nou pa vann enfòmasyon ou yo bay pèsonn.",
      ],
    },
    {
      title: "Kiyès ki wè enfòmasyon yo",
      body: [
        [
          "Piblik la: non ou, foto pwofil ou, ak sa w pibliye (chante, kòmantè, pòs).",
          "Atis yo: non moun ki voye yo kado oswa don, ak mesaj yo ekri.",
          "Ekip UpMizik la: sèlman sa ki nesesè pou verifye peman, peye atis yo ak ede w.",
          "Sèvis teknik nou itilize: Supabase (baz done ak koneksyon), Hostinger (sèvè sit la), LiveKit (videyo live yo), Google (si w konekte ak Google), Anthropic (asistan Èd la: kesyon ou poze sou upmizik.com/ed voye bay li pou l ka reponn; UpMizik pa kenbe konvèsasyon yo). MonCash ak NatCash trete peman ou fè sou aplikasyon pa yo.",
          "Otorite yo, si lalwa mande l.",
        ],
      ],
    },
    {
      title: "Konbyen tan nou kenbe yo",
      body: [
        "Nou kenbe enfòmasyon ou tank kont ou egziste. Si w efase kont ou, nou efase oswa nou anonimize enfòmasyon ou yo, eksepte dosye lajan yo (peman, retrè) nou dwe kenbe pou kontablite.",
      ],
    },
    {
      title: "Dwa ou",
      body: [
        `Ou ka mande nou wè, korije oswa efase enfòmasyon ou yo, oswa fèmen kont ou. Ekri nou sou ${CONTACT_EMAIL}. Ou ka efase kont ou poukont ou sou paj upmizik.com/efase-kont. Ou ka chanje non w, foto w ak enfòmasyon pwofil ou nenpòt ki lè sou sit la.`,
      ],
    },
    {
      title: "Sekirite",
      body: [
        "Koneksyon ak sit la chifre (HTTPS). Modpas ak PIN yo chifre. Foto prèv peman ak pyès idantite yo nan yon espas prive: se sèlman ekip la ki ka wè yo. Pa pataje modpas ou ni PIN ou ak pèsonn.",
      ],
    },
    {
      title: "Timoun",
      body: ["UpMizik pa fèt pou timoun ki gen mwens pase 13 an. Pou vann mizik oswa retire lajan, fòk ou gen omwen 18 an, oswa pèmisyon paran w."],
    },
    {
      title: "Chanjman",
      body: ["Nou ka chanje règ sa yo. Dat ki anlè paj la montre dènye mizajou a. Si chanjman an enpòtan, n ap avèti w sou sit la."],
    },
  ],
};

const FR: LegalDoc = {
  title: "Politique de confidentialité",
  updated: "Dernière mise à jour : 20 décembre 2026",
  intro:
    "UpMizik (upmizik.com) est une plateforme pour écouter et soutenir la musique haïtienne. Cette page explique quelles informations nous collectons, pourquoi, et avec qui nous les partageons. En utilisant UpMizik, vous acceptez cette politique.",
  other: { href: "/kondisyon", label: "Conditions d'utilisation" },
  sections: [
    {
      title: "Informations collectées",
      body: [
        [
          "Votre compte : nom, e-mail et mot de passe. Le mot de passe est chiffré : personne ne peut le lire, pas même l'équipe UpMizik.",
          "Si vous vous connectez avec Google : Google nous transmet uniquement votre nom et votre e-mail.",
          "Artistes : numéro de téléphone/WhatsApp, zone, PIN de retrait (chiffré), numéro MonCash/NatCash pour les retraits, photo de la preuve de paiement et référence de transaction.",
          "Membres affiliés : nom complet et photo d'une pièce d'identité pour vérifier la demande.",
          "Votre activité : chansons écoutées, j'aime, commentaires, abonnements, cadeaux, crédits et dons.",
          "Informations techniques : adresse IP et type de navigateur lors de la connexion (pour la sécurité de votre compte), et abonnement aux notifications push si vous les activez.",
          "Petits fichiers dans votre navigateur (cookies et stockage local) : pour rester connecté et retenir votre langue, votre thème et les préférences du lecteur.",
        ],
      ],
    },
    {
      title: "Pourquoi nous les utilisons",
      body: [
        [
          "Créer et gérer votre compte, et le protéger.",
          "Compter les écoutes et les streams, et payer leur part aux artistes et collaborateurs.",
          "Vérifier les paiements MonCash/NatCash (abonnements, crédits, dons) et les demandes de retrait.",
          "Envoyer les notifications que vous avez demandées (nouvelles chansons, messages, cadeaux).",
          "Montrer aux artistes des statistiques sur leur musique. Ces statistiques ne révèlent pas les informations privées des auditeurs.",
          "Prévenir la fraude et les abus.",
        ],
        "Nous ne vendons vos informations à personne.",
      ],
    },
    {
      title: "Qui voit les informations",
      body: [
        [
          "Le public : votre nom, votre photo de profil et ce que vous publiez (chansons, commentaires, publications).",
          "Les artistes : le nom des personnes qui leur envoient des cadeaux ou des dons, et leurs messages.",
          "L'équipe UpMizik : seulement ce qui est nécessaire pour vérifier les paiements, payer les artistes et vous aider.",
          "Nos prestataires techniques : Supabase (base de données et connexion), Hostinger (serveur du site), LiveKit (vidéo des lives), Google (si vous vous connectez avec Google), Anthropic (assistant d’aide : les questions posées sur upmizik.com/ed lui sont envoyées pour obtenir une réponse ; UpMizik ne conserve pas les conversations). MonCash et NatCash traitent les paiements que vous faites dans leurs applications.",
          "Les autorités, si la loi l'exige.",
        ],
      ],
    },
    {
      title: "Durée de conservation",
      body: [
        "Nous conservons vos informations tant que votre compte existe. Si vous supprimez votre compte, nous supprimons ou anonymisons vos informations, sauf les registres financiers (paiements, retraits) que nous devons conserver pour la comptabilité.",
      ],
    },
    {
      title: "Vos droits",
      body: [
        `Vous pouvez demander à consulter, corriger ou supprimer vos informations, ou fermer votre compte. Écrivez-nous à ${CONTACT_EMAIL}. Vous pouvez supprimer vous-même votre compte sur la page upmizik.com/efase-kont. Vous pouvez modifier votre nom, votre photo et votre profil à tout moment sur le site.`,
      ],
    },
    {
      title: "Sécurité",
      body: [
        "La connexion au site est chiffrée (HTTPS). Les mots de passe et les PIN sont chiffrés. Les preuves de paiement et les pièces d'identité sont dans un espace privé, visible seulement par l'équipe. Ne partagez jamais votre mot de passe ni votre PIN.",
      ],
    },
    {
      title: "Enfants",
      body: ["UpMizik n'est pas destiné aux enfants de moins de 13 ans. Pour vendre de la musique ou retirer de l'argent, vous devez avoir au moins 18 ans, ou l'autorisation de vos parents."],
    },
    {
      title: "Modifications",
      body: ["Nous pouvons modifier cette politique. La date en haut de la page indique la dernière mise à jour. Si le changement est important, nous vous en informerons sur le site."],
    },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const doc = await getLang() === "fr" ? FR : HT;
  return { title: `${doc.title} | UpMizik` };
}

export default async function PrivacyPage() {
  return <LegalPage doc={await getLang() === "fr" ? FR : HT} />;
}
