// Run with: node --test src/lib/i18n/notifications.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { translateNotification } from "./notifications.ts";

const fr = (s: string) => translateNotification(s, "fr");

const CASES: [string, string][] = [
  ["Artist Contest la kòmanse demen", "L'Artist Contest commence demain"],
  [
    "Plas ou rezève ak « Lakay ». N ap antre l pou ou otomatikman a minwi (lè Ayiti).",
    "Votre place est réservée avec « Lakay ». Nous l'inscrirons automatiquement à minuit (heure d'Haïti).",
  ],
  [
    "Konkou a lanse a minwi (lè Ayiti). Vin sipòte atis ou renmen yo.",
    "Le concours est lancé à minuit (heure d'Haïti). Venez soutenir vos artistes préférés.",
  ],
  [
    "« Lakay » antre nan konkou a. Pataje lyen ou pou fanatik ou yo ka sipòte w.",
    "« Lakay » participe au concours. Partagez votre lien pour que vos fans vous soutiennent.",
  ],
  [
    "Vin sipòte atis ou renmen yo. Ou se atis? Vin atis sou UpMizik pou w antre nan pwochen konkou a.",
    "Venez soutenir vos artistes préférés. Vous êtes artiste ? Devenez artiste sur UpMizik pour participer au prochain concours.",
  ],
  ["🎉 Kont atis ou apwouve!", "🎉 Votre compte artiste est approuvé !"],
  ["💝 Ou resevwa yon don!", "💝 Vous avez reçu un don !"],
  [
    "Jan voye $10 (1 310 goud) pou chante « Lakay ».\nPa w: 917 goud. L ap disponib pou retrè depi mwa sa a fini.\n\nMesaj: « Bravo »",
    "Jan a envoyé $10 (1 310 gourdes) pour la chanson « Lakay ».\nVotre part : 917 gourdes. Disponible au retrait dès la fin de ce mois.\n\nMessage : « Bravo »",
  ],
  ["Yon fanatik voye $5 (655 goud).", "Un fan a envoyé $5 (655 gourdes)."],
  ["🎉 Nouvo nivo: 🔥 Zetwal k ap monte", "🎉 Nouveau niveau : 🔥 Étoile montante"],
  ["Nouvo nivo: 🥈 Ajan", "Nouveau niveau : 🥈 Argent"],
  ["Mizik ou depase 10 000 ekout + stream sou UpMizik.", "Votre musique a dépassé 10 000 écoutes + streams sur UpMizik."],
  ["💬 Mari reponn kòmantè w", "💬 Mari a répondu à votre commentaire"],
  ["Mari kòmante « Lakay »", "Mari a commenté « Lakay »"],
  ["Yon fanatik renmen « Lakay »!", "Un fan aime « Lakay » !"],
  ["Mari renmen stati ou!", "Mari aime votre statut !"],
  ["Mari abone nan ou!", "Mari s'est abonné à vous !"],
  ["Mari voye 🌹 Woz x3 sou « Lakay »: « mèsi »", "Mari a envoyé 🌹 Rose x3 sur « Lakay »: « mèsi »"],
  ["Mari voye 💎 Diaman x1 sou pwofil ou.", "Mari a envoyé 💎 Diamant x1 sur votre profil."],
  ["Mari achte « Lakay » (🪙 50).", "Mari a acheté « Lakay » (🪙 50)."],
  ["Retrè ou a peye", "Votre retrait a été payé"],
  [
    "Nou voye 3 275.00 HTG ($25.00 a 131 HTG pou 1 USD) sou MonCash. Referans: ABC123.",
    "Nous avons envoyé 3 275.00 HTG ($25.00 à 131 HTG pour 1 USD) sur MonCash. Référence : ABC123.",
  ],
  ["Retrè $25.00 la: Nimewo a pa bon. Lajan an retounen sou balans ou.", "Retrait de $25.00 : Nimewo a pa bon. L'argent est revenu sur votre solde."],
  ["Lajan streams ou pou 12/2026 disponib kounye a: $4.20.", "L'argent de vos streams pour 12/2026 est disponible : $4.20."],
  ["Plan Pro ou aktif", "Votre plan Pro est actif"],
  ["Boost pwofil ou aktif jiska 25/12/2026.", "Boost de votre profil actif jusqu'au 25/12/2026."],
  ["🔴 Mari ap fè live kounye a!", "🔴 Mari est en live maintenant !"],
  ["Rezon: foto a pa klè", "Raison : foto a pa klè"],
  ["Mesaj ekip la ekri: bonjou tout moun", "Mesaj ekip la ekri: bonjou tout moun"],
];

test("Kreyòl notifications become French", () => {
  for (const [ht, expected] of CASES) assert.equal(fr(ht), expected);
});

test("Kreyòl stays untouched", () => {
  assert.equal(translateNotification("💝 Ou resevwa yon don!", "ht"), "💝 Ou resevwa yon don!");
});

test("text typed by people is not rewritten", () => {
  assert.equal(fr("Atis la bon anpil, Yon atis konsa ra"), "Atis la bon anpil, Yon atis konsa ra");
  assert.equal(fr("💖 Atis la di w mèsi!"), "💖 L'artiste vous dit merci !");
  assert.equal(fr("🔴 Yon atis ap fè live kounye a!"), "🔴 Un artiste est en live maintenant !");
});
