import type { Metadata } from "next";
import { LegalPage, type LegalDoc } from "@/components/legal/LegalPage";
import { getLang } from "@/lib/i18n/server";
import { CONTACT_EMAIL } from "@/lib/site";

const HT: LegalDoc = {
  title: "Kondisyon itilizasyon",
  updated: "Dènye mizajou: 20 desanm 2026",
  intro:
    "Kondisyon sa yo esplike règ pou itilize UpMizik (upmizik.com). Lè w kreye yon kont oswa lè w itilize sit la, ou dakò ak yo. Si w pa dakò, pa itilize sit la.",
  other: { href: "/konfidansyalite", label: "Règ konfidansyalite" },
  sections: [
    {
      title: "Kont ou",
      body: [
        [
          "Bay enfòmasyon ki vre lè w enskri.",
          "Ou responsab sa k fèt ak kont ou. Pa pataje modpas ou ni PIN retrè ou.",
          "Yon moun pa ka gen plizyè kont pou twonpe kontè yo, peman yo oswa konkou yo.",
        ],
      ],
    },
    {
      title: "Mizik ak kontni atis yo pibliye",
      body: [
        "Lè yon atis pibliye yon chante, li deklare li gen tout dwa sou li (oswa pèmisyon moun ki genyen yo). Atis la rete pwopriyetè mizik li. Li bay UpMizik dwa pou difize l, montre l ak fè pwomosyon l sou platfòm nan, tank chante a rete sou sit la.",
        "Nou ka retire kontni ki vyole dwa lòt moun oswa règ sa yo. Si w panse yon kontni sou UpMizik vyole dwa ou, ekri nou.",
      ],
    },
    {
      title: "Sa ki entèdi",
      body: [
        [
          "Pibliye mizik, imaj oswa videyo ki pa pou ou san pèmisyon.",
          "Kontni ki gen vyolans, rayisman, pònografi oswa ki atake yon moun.",
          "Fo ekout, fo streams, robo oswa nenpòt teknik pou twonpe kontè yo ak peman yo.",
          "Fo prèv peman.",
          "Eseye antre nan kont lòt moun oswa nan sistèm sit la.",
        ],
      ],
    },
    {
      title: "Plan, kredi ak peman",
      body: [
        [
          "Pri plan yo (Atis Starter, Atis Pro) ak kredi yo parèt sou sit la. Ou peye ak MonCash oswa NatCash, epi ekip UpMizik la verifye chak peman alamen.",
          "Pa gen renouvèlman otomatik: ou peye pou peryòd ou chwazi a sèlman.",
          "Kredi yo sèvi sèlman sou UpMizik (kado, achte mizik). Yo pa lajan, e yo pa ka chanje an lajan.",
          "Si gen yon pwoblèm ak yon peman, ekri nou: n ap egzamine chak ka.",
        ],
      ],
    },
    {
      title: "Lajan atis yo",
      body: [
        [
          "Atis la touche 85% sou don, kado ak vant mizik li. UpMizik kenbe 15% pou fè platfòm nan mache.",
          "Lajan streams yo soti nan yon bidjè chak mwa. Se sèlman atis ki gen yon plan aktif ki touche l, e se sèlman ekout moun ki gen kont ki konte.",
          "Lajan an pataje ant atis la ak kolaboratè li yo dapre pousantaj ki sou chak chante.",
          "Retrè yo fèt an goud sou MonCash oswa NatCash, ak to dola jou peman an. Minimòm nan ak lòt règ retrè yo parèt nan espas atis la.",
          "Nou ka kenbe oswa anile lajan ki soti nan fwod (fo ekout, fo prèv).",
        ],
      ],
    },
    {
      title: "Suspansyon kont",
      body: [
        "Nou ka bloke oswa fèmen yon kont ki pa respekte kondisyon sa yo. Si w panse se yon erè, ekri nou.",
      ],
    },
    {
      title: "Responsabilite",
      body: [
        "Nou fè tout sa nou kapab pou sit la mache byen, men li ka gen pàn oswa erè. UpMizik pa responsab kontni moun yo pibliye, ni pèt ki soti nan yon pàn MonCash, NatCash oswa entènèt.",
      ],
    },
    {
      title: "Chanjman ak kontak",
      body: [
        `Nou ka chanje kondisyon sa yo. Dat ki anlè paj la montre dènye mizajou a. Pou nenpòt kesyon: ${CONTACT_EMAIL}.`,
      ],
    },
  ],
};

const FR: LegalDoc = {
  title: "Conditions d'utilisation",
  updated: "Dernière mise à jour : 20 décembre 2026",
  intro:
    "Ces conditions expliquent les règles d'utilisation d'UpMizik (upmizik.com). En créant un compte ou en utilisant le site, vous les acceptez. Si vous n'êtes pas d'accord, n'utilisez pas le site.",
  other: { href: "/konfidansyalite", label: "Politique de confidentialité" },
  sections: [
    {
      title: "Votre compte",
      body: [
        [
          "Donnez des informations exactes lors de l'inscription.",
          "Vous êtes responsable de ce qui se fait avec votre compte. Ne partagez ni votre mot de passe ni votre PIN de retrait.",
          "Une personne ne peut pas avoir plusieurs comptes pour fausser les compteurs, les paiements ou les concours.",
        ],
      ],
    },
    {
      title: "Musique et contenus publiés par les artistes",
      body: [
        "En publiant une chanson, l'artiste déclare détenir tous les droits nécessaires (ou l'autorisation des ayants droit). L'artiste reste propriétaire de sa musique. Il accorde à UpMizik le droit de la diffuser, de l'afficher et d'en faire la promotion sur la plateforme, tant que la chanson reste sur le site.",
        "Nous pouvons retirer un contenu qui viole les droits d'autrui ou ces règles. Si vous pensez qu'un contenu sur UpMizik viole vos droits, écrivez-nous.",
      ],
    },
    {
      title: "Ce qui est interdit",
      body: [
        [
          "Publier de la musique, des images ou des vidéos qui ne vous appartiennent pas sans autorisation.",
          "Les contenus violents, haineux, pornographiques ou qui attaquent une personne.",
          "Les fausses écoutes, faux streams, robots ou toute technique pour fausser les compteurs et les paiements.",
          "Les fausses preuves de paiement.",
          "Tenter d'accéder au compte d'autrui ou aux systèmes du site.",
        ],
      ],
    },
    {
      title: "Abonnements, crédits et paiements",
      body: [
        [
          "Les prix des abonnements (Artiste Starter, Artiste Pro) et des crédits sont affichés sur le site. Vous payez par MonCash ou NatCash, et l'équipe UpMizik vérifie chaque paiement manuellement.",
          "Pas de renouvellement automatique : vous payez uniquement la période choisie.",
          "Les crédits servent uniquement sur UpMizik (cadeaux, achat de musique). Ce n'est pas de l'argent et ils ne peuvent pas être échangés contre de l'argent.",
          "En cas de problème avec un paiement, écrivez-nous : nous examinons chaque cas.",
        ],
      ],
    },
    {
      title: "Revenus des artistes",
      body: [
        [
          "L'artiste reçoit 85 % des dons, cadeaux et ventes de sa musique. UpMizik garde 15 % pour faire fonctionner la plateforme.",
          "L'argent des streams vient d'un budget mensuel. Seuls les artistes avec un abonnement actif le reçoivent, et seules les écoutes de personnes ayant un compte comptent.",
          "L'argent est partagé entre l'artiste et ses collaborateurs selon les pourcentages de chaque chanson.",
          "Les retraits se font en gourdes par MonCash ou NatCash, au taux du dollar du jour du paiement. Le minimum et les autres règles de retrait sont affichés dans l'espace artiste.",
          "Nous pouvons retenir ou annuler l'argent provenant d'une fraude (fausses écoutes, fausses preuves).",
        ],
      ],
    },
    {
      title: "Suspension de compte",
      body: ["Nous pouvons bloquer ou fermer un compte qui ne respecte pas ces conditions. Si vous pensez que c'est une erreur, écrivez-nous."],
    },
    {
      title: "Responsabilité",
      body: [
        "Nous faisons de notre mieux pour que le site fonctionne bien, mais il peut y avoir des pannes ou des erreurs. UpMizik n'est pas responsable des contenus publiés par les utilisateurs, ni des pertes dues à une panne de MonCash, de NatCash ou d'Internet.",
      ],
    },
    {
      title: "Modifications et contact",
      body: [`Nous pouvons modifier ces conditions. La date en haut de la page indique la dernière mise à jour. Pour toute question : ${CONTACT_EMAIL}.`],
    },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const doc = await getLang() === "fr" ? FR : HT;
  return { title: `${doc.title} | UpMizik` };
}

export default async function TermsPage() {
  return <LegalPage doc={await getLang() === "fr" ? FR : HT} />;
}
